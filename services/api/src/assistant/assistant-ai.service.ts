// SPDX-License-Identifier: Apache-2.0
import { Injectable } from '@nestjs/common';
import type {
  AiChatResult,
  AssistantAiClient,
  AssistantAiMessage,
} from './assistant-ai.types';
import { CloudflareAiService } from './cloudflare-ai.service';
import { OpenAiCompatibleAiService } from './openai-compatible-ai.service';

type AssistantAiProvider = 'cloudflare' | 'openai-compatible';

// Facade chọn provider AI. Mặc định Cloudflare; đặt
// ASSISTANT_AI_PROVIDER=openai-compatible để dùng DeepSeek/OpenAI/self-host.
// Có thể đặt ASSISTANT_AI_FALLBACK_PROVIDER=cloudflare|openai-compatible|none.
@Injectable()
export class AssistantAiService implements AssistantAiClient {
  constructor(
    private readonly cloudflare: CloudflareAiService,
    private readonly openaiCompatible: OpenAiCompatibleAiService,
  ) {}

  get enabled(): boolean {
    return this.cloudflare.enabled || this.openaiCompatible.enabled;
  }

  get available(): boolean {
    return (
      this.primary().available ||
      (this.fallback()?.available ?? false)
    );
  }

  get modelName(): string {
    const primary = this.primary();
    if (primary.available) {
      return primary.modelName;
    }
    return this.fallback()?.modelName ?? primary.modelName;
  }

  get providerName(): string {
    const primary = this.primary();
    if (primary.available) {
      return primary.providerName;
    }
    return this.fallback()?.providerName ?? primary.providerName;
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
    const primary = this.primary();
    if (primary.available) {
      const result = await primary.chatWithUsage(messages, maxTokens);
      if (result) {
        return result;
      }
    }
    const fallback = this.fallback();
    if (fallback?.available) {
      return fallback.chatWithUsage(messages, maxTokens);
    }
    return null;
  }

  private provider(): AssistantAiProvider {
    const value = (process.env.ASSISTANT_AI_PROVIDER ?? '')
      .trim()
      .toLowerCase();
    return value === 'openai-compatible' ||
      value === 'openai' ||
      value === 'deepseek'
      ? 'openai-compatible'
      : 'cloudflare';
  }

  private fallbackProvider(): AssistantAiProvider | null {
    const value = (process.env.ASSISTANT_AI_FALLBACK_PROVIDER ?? '')
      .trim()
      .toLowerCase();
    if (value === 'none' || value === 'off') {
      return null;
    }
    if (
      value === 'openai-compatible' ||
      value === 'openai' ||
      value === 'deepseek'
    ) {
      return 'openai-compatible';
    }
    if (value === 'cloudflare') {
      return 'cloudflare';
    }
    return this.provider() === 'openai-compatible'
      ? 'cloudflare'
      : 'openai-compatible';
  }

  private primary(): AssistantAiClient {
    return this.provider() === 'openai-compatible'
      ? this.openaiCompatible
      : this.cloudflare;
  }

  private fallback(): AssistantAiClient | null {
    const fallback = this.fallbackProvider();
    if (!fallback || fallback === this.provider()) {
      return null;
    }
    return fallback === 'openai-compatible'
      ? this.openaiCompatible
      : this.cloudflare;
  }
}
