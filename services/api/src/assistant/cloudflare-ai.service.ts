// SPDX-License-Identifier: Apache-2.0
import { Injectable, Logger } from '@nestjs/common';

export const DEFAULT_ASSISTANT_MODEL = '@cf/qwen/qwen3.8-27b';
const TIMEOUT_MS = 25_000;

interface CloudflareResponse {
  result?: {
    response?: unknown;
    choices?: Array<{ message?: { content?: unknown } }>;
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

// Client Workers AI riêng cho chat/assistant. Không dùng chung model với
// chuẩn hóa địa chỉ: địa chỉ cần 8B nhanh, assistant cần model lớn hơn.
@Injectable()
export class CloudflareAiService {
  private readonly logger = new Logger(CloudflareAiService.name);
  private readonly accountId = (process.env.CLOUDFLARE_ACCOUNT_ID ?? '').trim();
  private readonly apiToken = (process.env.CLOUDFLARE_API_TOKEN ?? '').trim();
  private readonly model =
    (process.env.CLOUDFLARE_CHAT_MODEL ?? '').trim() ||
    DEFAULT_ASSISTANT_MODEL;

  get enabled(): boolean {
    return this.accountId.length > 0 && this.apiToken.length > 0;
  }

  get modelName(): string {
    return this.model;
  }

  async chat(
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    maxTokens = 700,
  ): Promise<string | null> {
    if (!this.enabled) {
      return null;
    }
    const url = `https://api.cloudflare.com/client/v4/accounts/${this.accountId}/ai/run/${this.model}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const payload: Record<string, unknown> = {
      messages,
      max_tokens: maxTokens,
      temperature: 0.2,
    };
    // Qwen3 bật reasoning mặc định; tắt để giảm độ trễ và giữ JSON ổn định.
    if (this.model.includes('qwen')) {
      payload.chat_template_kwargs = { enable_thinking: false };
    }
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
        this.logger.warn(
          `Workers AI assistant trả ${response.status}: ${text.slice(0, 200)}`,
        );
        return null;
      }
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        return null;
      }
      return extractText(body);
    } catch (error) {
      this.logger.warn(
        `Workers AI assistant lỗi: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}
