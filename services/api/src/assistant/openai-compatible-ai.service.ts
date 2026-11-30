// SPDX-License-Identifier: Apache-2.0
import { Injectable, Logger } from '@nestjs/common';
import type {
  AiChatResult,
  AiUsage,
  AssistantAiClient,
  AssistantAiMessage,
} from './assistant-ai.types';

const DEFAULT_TIMEOUT_MS = 25_000;
const FAILURE_COOLDOWN_MS = 60_000;
const AUTH_COOLDOWN_MS = 5 * 60_000;
const QUOTA_COOLDOWN_MS = 5 * 60_000;

interface OpenAiUsage {
  prompt_tokens?: unknown;
  completion_tokens?: unknown;
}

interface OpenAiResponse {
  choices?: Array<{ message?: { content?: unknown } }>;
  usage?: OpenAiUsage;
}

function toNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function extractText(body: unknown): string | null {
  const content = (body as OpenAiResponse | null)?.choices?.[0]?.message
    ?.content;
  return typeof content === 'string' && content.trim() !== ''
    ? content
    : null;
}

function extractUsage(body: unknown): AiUsage {
  const usage = (body as OpenAiResponse | null)?.usage;
  return {
    promptTokens: toNumber(usage?.prompt_tokens),
    completionTokens: toNumber(usage?.completion_tokens),
    neurons: 0,
  };
}

function isPrivateHost(hostname: string): boolean {
  const raw = hostname.toLowerCase();
  const host =
    raw.startsWith('[') && raw.endsWith(']') ? raw.slice(1, -1) : raw;
  // Chặn toàn bộ IPv6 literal khi chưa bật allow-private: hiếm dùng cho API
  // công khai và dễ bỏ sót dải loopback/link-local/ULA.
  if (host.includes(':')) {
    return true;
  }
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.startsWith('169.254.') ||
    host.endsWith('.internal')
  );
}

function isValidBaseUrl(value: string, allowPrivate: boolean): boolean {
  try {
    const url = new URL(value);
    if (url.username !== '' || url.password !== '') {
      return false;
    }
    if (url.protocol === 'https:') {
      return allowPrivate || !isPrivateHost(url.hostname);
    }
    return url.protocol === 'http:' && allowPrivate;
  } catch {
    return false;
  }
}

function timeoutMs(): number {
  const text = (process.env.ASSISTANT_AI_TIMEOUT_MS ?? '').trim();
  if (text === '') {
    return DEFAULT_TIMEOUT_MS;
  }
  const value = Number(text);
  if (!Number.isFinite(value)) {
    return DEFAULT_TIMEOUT_MS;
  }
  return Math.min(60_000, Math.max(5_000, Math.floor(value)));
}

@Injectable()
export class OpenAiCompatibleAiService implements AssistantAiClient {
  private readonly logger = new Logger(OpenAiCompatibleAiService.name);
  private readonly apiKey = (
    process.env.ASSISTANT_AI_API_KEY ?? ''
  ).trim();
  private readonly model = (process.env.ASSISTANT_AI_MODEL ?? '').trim();
  private readonly fallbackModel = (
    process.env.ASSISTANT_AI_FALLBACK_MODEL ?? ''
  ).trim();
  private readonly supportsTemperature =
    (process.env.ASSISTANT_AI_SUPPORTS_TEMPERATURE ?? 'true')
      .trim()
      .toLowerCase() !== 'false';
  private readonly maxTokensField =
    (process.env.ASSISTANT_AI_MAX_TOKENS_FIELD ?? '').trim() ===
    'max_completion_tokens'
      ? 'max_completion_tokens'
      : 'max_tokens';
  private readonly allowPrivateHost =
    (process.env.ASSISTANT_AI_ALLOW_PRIVATE_HOST ?? 'false')
      .trim()
      .toLowerCase() === 'true';
  private readonly baseUrl = (
    process.env.ASSISTANT_AI_BASE_URL ?? ''
  )
    .trim()
    .replace(/\/+$/, '');
  private readonly baseUrlValid = isValidBaseUrl(
    this.baseUrl,
    this.allowPrivateHost,
  );
  private readonly requestTimeoutMs = timeoutMs();
  private failures = 0;
  private openUntil = 0;

  get enabled(): boolean {
    return (
      this.apiKey.length > 0 &&
      this.model.length > 0 &&
      this.baseUrl.length > 0 &&
      this.baseUrlValid
    );
  }

  get available(): boolean {
    return this.enabled && Date.now() >= this.openUntil;
  }

  get modelName(): string {
    return this.model;
  }

  get providerName(): string {
    return 'openai-compatible';
  }

  async chat(
    messages: AssistantAiMessage[],
    maxTokens = 700,
  ): Promise<string | null> {
    const result = await this.chatWithUsage(messages, maxTokens);
    return result?.text ?? null;
  }

  async chatWithUsage(
    messages: AssistantAiMessage[],
    maxTokens = 700,
  ): Promise<AiChatResult | null> {
    if (!this.available) {
      return null;
    }
    const endpoint = this.baseUrl.endsWith('/chat/completions')
      ? this.baseUrl
      : `${this.baseUrl}/chat/completions`;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const model =
        attempt === 0 || this.fallbackModel === ''
          ? this.model
          : this.fallbackModel;
      const payload: Record<string, unknown> = {
        model,
        messages,
        [this.maxTokensField]: maxTokens,
        stream: false,
      };
      if (this.supportsTemperature) {
        payload.temperature = 0.2;
      }
      const controller = new AbortController();
      const timer = setTimeout(
        () => controller.abort(),
        this.requestTimeoutMs,
      );
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        const text = await response.text();
        if (!response.ok) {
          const lower = text.toLowerCase();
          const capacityExceeded =
            response.status === 429 &&
            /capacity|overloaded|temporarily|try again/.test(lower) &&
            !/quota|insufficient|daily free allocation/.test(lower);
          if (
            (response.status >= 500 || capacityExceeded) &&
            attempt === 0
          ) {
            this.logger.warn(
              `OpenAI-compatible trả ${response.status}; thử lại${
                this.fallbackModel === '' ? '' : ' bằng fallback model'
              }.`,
            );
            continue;
          }
          this.logger.warn(
            `OpenAI-compatible trả ${response.status}: ${text.slice(0, 200)}`,
          );
          this.markFailure(
            response.status === 401 || response.status === 403
              ? 'http_auth'
              : capacityExceeded
                ? 'http_429_capacity'
                : response.status === 429
                  ? 'http_429'
                  : 'http_error',
          );
          return null;
        }
        let body: unknown;
        try {
          body = JSON.parse(text);
        } catch {
          this.markFailure('invalid_body');
          return null;
        }
        const answer = extractText(body);
        if (!answer) {
          this.markFailure('empty_answer');
          return null;
        }
        this.failures = 0;
        this.openUntil = 0;
        return {
          text: answer,
          usage: extractUsage(body),
          provider: 'openai-compatible',
          model,
        };
      } catch (error) {
        const aborted =
          error instanceof Error && error.name === 'AbortError';
        if (!aborted && attempt === 0) {
          this.logger.warn(
            'OpenAI-compatible lỗi mạng; thử lại một lần.',
          );
          continue;
        }
        this.logger.warn(
          `OpenAI-compatible lỗi: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
        this.markFailure('exception');
        return null;
      } finally {
        clearTimeout(timer);
      }
    }
    return null;
  }

  private markFailure(reason: string): void {
    this.failures += 1;
    const cooldownMs =
      reason === 'http_auth' || reason === 'http_429'
        ? AUTH_COOLDOWN_MS
        : reason === 'http_429_capacity'
          ? FAILURE_COOLDOWN_MS
          : this.failures >= 3
            ? FAILURE_COOLDOWN_MS
            : 0;
    if (cooldownMs === 0) {
      return;
    }
    this.openUntil = Date.now() + cooldownMs;
    this.failures = 0;
    this.logger.warn(
      `Tạm ngắt OpenAI-compatible ${Math.round(
        cooldownMs / 1000,
      )}s (${reason}) để dùng fallback.`,
    );
  }
}
