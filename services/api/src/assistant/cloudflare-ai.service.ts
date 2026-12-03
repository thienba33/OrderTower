// SPDX-License-Identifier: Apache-2.0
import { Injectable, Logger } from '@nestjs/common';
import type {
  AiChatResult,
  AiUsage,
  AssistantAiClient,
  AssistantAiMessage,
} from './assistant-ai.types';

export const DEFAULT_ASSISTANT_MODEL = '@cf/qwen/qwen3.8-27b';
const TIMEOUT_MS = 25_000;
const FAILURE_COOLDOWN_MS = 60_000;
const QUOTA_COOLDOWN_MS = 5 * 60_000;

interface CloudflareUsage {
  prompt_tokens?: unknown;
  completion_tokens?: unknown;
  neurons?: unknown;
}

interface CloudflareResponse {
  result?: {
    response?: unknown;
    choices?: Array<{ message?: { content?: unknown } }>;
    usage?: CloudflareUsage;
  };
}

function extractText(body: unknown): string | null {
  const result = (body as CloudflareResponse | null)?.result;
  const direct = result?.response;
  if (typeof direct === 'string' && direct.trim() !== '') {
    return direct;
  }
  const content = result?.choices?.[0]?.message?.content;
  return typeof content === 'string' && content.trim() !== ''
    ? content
    : null;
}

function toNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function extractUsage(body: unknown): AiUsage {
  const usage = (body as CloudflareResponse | null)?.result?.usage;
  return {
    promptTokens: toNumber(usage?.prompt_tokens),
    completionTokens: toNumber(usage?.completion_tokens),
    neurons: toNumber(usage?.neurons),
  };
}

// Client Workers AI riêng cho chat/assistant. Không dùng chung model với
// chuẩn hóa địa chỉ: địa chỉ cần 8B nhanh, assistant cần model lớn hơn.
@Injectable()
export class CloudflareAiService implements AssistantAiClient {
  private readonly logger = new Logger(CloudflareAiService.name);
  private readonly accountId = (process.env.CLOUDFLARE_ACCOUNT_ID ?? '').trim();
  private readonly apiToken = (process.env.CLOUDFLARE_API_TOKEN ?? '').trim();
  private readonly model =
    (process.env.CLOUDFLARE_CHAT_MODEL ?? '').trim() ||
    DEFAULT_ASSISTANT_MODEL;
  private readonly fallbackModel = (
    process.env.CLOUDFLARE_CHAT_FALLBACK_MODEL ?? ''
  ).trim();
  private failures = 0;
  private openUntil = 0;

  get enabled(): boolean {
    return this.accountId.length > 0 && this.apiToken.length > 0;
  }

  // Circuit breaker: sau lỗi liên tiếp hoặc 429 quota, tạm bỏ AI để request
  // đi thẳng vào fallback luật thay vì chờ timeout.
  get available(): boolean {
    return this.enabled && Date.now() >= this.openUntil;
  }

  get modelName(): string {
    return this.model;
  }

  get providerName(): string {
    return 'cloudflare';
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
    // Retry một lần cho 5xx/network reset. Không retry 429 quota hoặc timeout
    // vì sẽ làm request chậm gấp đôi. Lần 2 dùng fallback model nếu có.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const model =
        attempt === 0 || this.fallbackModel === ''
          ? this.model
          : this.fallbackModel;
      const url = `https://api.cloudflare.com/client/v4/accounts/${this.accountId}/ai/run/${model}`;
      const payload: Record<string, unknown> = {
        messages,
        max_tokens: maxTokens,
        temperature: 0.2,
      };
      // Qwen3 bật reasoning mặc định; tắt để giảm độ trễ và giữ JSON ổn định.
      if (model.includes('qwen')) {
        payload.chat_template_kwargs = { enable_thinking: false };
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.apiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        const text = await response.text();
        if (!response.ok) {
          const capacityExceeded =
            response.status === 429 &&
            /capacity temporarily exceeded/i.test(text);
          if (
            (response.status >= 500 || capacityExceeded) &&
            attempt === 0
          ) {
            this.logger.warn(
              `Workers AI assistant trả ${response.status}; thử lại${
                this.fallbackModel === '' ? '' : ' bằng fallback model'
              }.`,
            );
            continue;
          }
          this.logger.warn(
            `Workers AI assistant trả ${response.status}: ${text.slice(0, 200)}`,
          );
          this.markFailure(
            capacityExceeded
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
          provider: 'cloudflare',
          model,
        };
      } catch (error) {
        const aborted =
          error instanceof Error && error.name === 'AbortError';
        if (!aborted && attempt === 0) {
          this.logger.warn(
            'Workers AI assistant lỗi mạng; thử lại một lần.',
          );
          continue;
        }
        this.logger.warn(
          `Workers AI assistant lỗi: ${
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
      reason === 'http_429'
        ? QUOTA_COOLDOWN_MS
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
      `Tạm ngắt Workers AI ${Math.round(
        cooldownMs / 1000,
      )}s (${reason}) để dùng fallback luật.`,
    );
  }
}
