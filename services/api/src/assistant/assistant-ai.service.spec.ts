// SPDX-License-Identifier: Apache-2.0
import { AssistantAiService } from './assistant-ai.service';
import type { CloudflareAiService } from './cloudflare-ai.service';
import type { OpenAiCompatibleAiService } from './openai-compatible-ai.service';

const originalProvider = process.env.ASSISTANT_AI_PROVIDER;
const originalFallback = process.env.ASSISTANT_AI_FALLBACK_PROVIDER;

describe('AssistantAiService', () => {
  beforeEach(() => {
    delete process.env.ASSISTANT_AI_PROVIDER;
    delete process.env.ASSISTANT_AI_FALLBACK_PROVIDER;
  });

  afterEach(() => {
    for (const [key, value] of [
      ['ASSISTANT_AI_PROVIDER', originalProvider],
      ['ASSISTANT_AI_FALLBACK_PROVIDER', originalFallback],
    ] as const) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  function clients(options: {
    cloudflareAvailable?: boolean;
    openaiAvailable?: boolean;
    openaiResult?: {
      text: string;
      usage: { promptTokens: number; completionTokens: number; neurons: number };
    } | null;
  }) {
    const cloudflare = {
      enabled: true,
      available: options.cloudflareAvailable ?? true,
      modelName: 'cloudflare-model',
      providerName: 'cloudflare',
      chatWithUsage: jest.fn(async () => ({
        text: 'cloudflare',
        usage: { promptTokens: 1, completionTokens: 1, neurons: 1 },
        provider: 'cloudflare',
        model: 'cloudflare-model',
      })),
    } as unknown as CloudflareAiService;
    const openaiCompatible = {
      enabled: true,
      available: options.openaiAvailable ?? true,
      modelName: 'deepseek-chat',
      providerName: 'openai-compatible',
      chatWithUsage: jest.fn(async () =>
        options.openaiResult
          ? {
              provider: 'openai-compatible',
              model: 'deepseek-chat',
              ...options.openaiResult,
            }
          : null,
      ),
    } as unknown as OpenAiCompatibleAiService;
    return {
      service: new AssistantAiService(cloudflare, openaiCompatible),
      cloudflare,
      openaiCompatible,
    };
  }

  it('mặc định dùng Cloudflare', async () => {
    const { service, cloudflare, openaiCompatible } = clients({
      openaiResult: {
        text: 'openai',
        usage: { promptTokens: 2, completionTokens: 1, neurons: 0 },
      },
    });

    const result = await service.chatWithUsage([
      { role: 'user', content: 'ping' },
    ]);

    expect(result?.text).toBe('cloudflare');
    expect(service.providerName).toBe('cloudflare');
    expect(cloudflare.chatWithUsage).toHaveBeenCalled();
    expect(openaiCompatible.chatWithUsage).not.toHaveBeenCalled();
  });

  it('chọn OpenAI-compatible khi ASSISTANT_AI_PROVIDER=openai-compatible', async () => {
    process.env.ASSISTANT_AI_PROVIDER = 'openai-compatible';
    const { service, cloudflare, openaiCompatible } = clients({
      openaiResult: {
        text: 'deepseek',
        usage: { promptTokens: 2, completionTokens: 1, neurons: 0 },
      },
    });

    const result = await service.chatWithUsage([
      { role: 'user', content: 'ping' },
    ]);

    expect(result?.text).toBe('deepseek');
    expect(result?.provider).toBe('openai-compatible');
    expect(service.providerName).toBe('openai-compatible');
    expect(service.modelName).toBe('deepseek-chat');
    expect(openaiCompatible.chatWithUsage).toHaveBeenCalled();
    expect(cloudflare.chatWithUsage).not.toHaveBeenCalled();
  });

  it('fallback Cloudflare khi provider ngoài không available', async () => {
    process.env.ASSISTANT_AI_PROVIDER = 'openai-compatible';
    const { service, cloudflare } = clients({
      openaiAvailable: false,
      openaiResult: null,
    });

    const result = await service.chatWithUsage([
      { role: 'user', content: 'ping' },
    ]);

    expect(result?.text).toBe('cloudflare');
    expect(result?.provider).toBe('cloudflare');
    expect(service.providerName).toBe('cloudflare');
    expect(cloudflare.chatWithUsage).toHaveBeenCalled();
  });

  it('fallback Cloudflare khi provider ngoài trả null', async () => {
    process.env.ASSISTANT_AI_PROVIDER = 'openai-compatible';
    const { service, cloudflare } = clients({
      openaiResult: null,
    });

    const result = await service.chatWithUsage([
      { role: 'user', content: 'ping' },
    ]);

    expect(result?.text).toBe('cloudflare');
    expect(result?.provider).toBe('cloudflare');
    expect(cloudflare.chatWithUsage).toHaveBeenCalled();
  });

  it('tắt fallback khi ASSISTANT_AI_FALLBACK_PROVIDER=none', async () => {
    process.env.ASSISTANT_AI_PROVIDER = 'openai-compatible';
    process.env.ASSISTANT_AI_FALLBACK_PROVIDER = 'none';
    const { service, cloudflare } = clients({
      openaiResult: null,
    });

    const result = await service.chatWithUsage([
      { role: 'user', content: 'ping' },
    ]);

    expect(result).toBeNull();
    expect(cloudflare.chatWithUsage).not.toHaveBeenCalled();
  });
});
