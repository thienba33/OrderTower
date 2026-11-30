// SPDX-License-Identifier: Apache-2.0
import { CloudflareAiService } from './cloudflare-ai.service';

const originalAccount = process.env.CLOUDFLARE_ACCOUNT_ID;
const originalToken = process.env.CLOUDFLARE_API_TOKEN;
const originalModel = process.env.CLOUDFLARE_CHAT_MODEL;
const originalFallback = process.env.CLOUDFLARE_CHAT_FALLBACK_MODEL;

describe('CloudflareAiService', () => {
  beforeEach(() => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'account-test';
    process.env.CLOUDFLARE_API_TOKEN = 'token-test';
    process.env.CLOUDFLARE_CHAT_MODEL = '@cf/qwen/qwen3.8-27b';
  });

  afterEach(() => {
    jest.restoreAllMocks();
    if (originalAccount === undefined) {
      delete process.env.CLOUDFLARE_ACCOUNT_ID;
    } else {
      process.env.CLOUDFLARE_ACCOUNT_ID = originalAccount;
    }
    if (originalToken === undefined) {
      delete process.env.CLOUDFLARE_API_TOKEN;
    } else {
      process.env.CLOUDFLARE_API_TOKEN = originalToken;
    }
    if (originalModel === undefined) {
      delete process.env.CLOUDFLARE_CHAT_MODEL;
    } else {
      process.env.CLOUDFLARE_CHAT_MODEL = originalModel;
    }
    if (originalFallback === undefined) {
      delete process.env.CLOUDFLARE_CHAT_FALLBACK_MODEL;
    } else {
      process.env.CLOUDFLARE_CHAT_FALLBACK_MODEL = originalFallback;
    }
  });

  it('trả text + usage khi Workers AI thành công', async () => {
    jest.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(
        JSON.stringify({
          result: {
            choices: [{ message: { content: 'Xin chào' } }],
            usage: {
              prompt_tokens: 3,
              completion_tokens: 2,
              neurons: 1,
            },
          },
        }),
        { status: 200 },
      ),
    );

    const service = new CloudflareAiService();
    const result = await service.chatWithUsage([
      { role: 'user', content: 'ping' },
    ]);

    expect(result?.text).toBe('Xin chào');
    expect(result?.usage).toEqual({
      promptTokens: 3,
      completionTokens: 2,
      neurons: 1,
    });
    expect(service.available).toBe(true);
  });

  it('retry một lần khi Workers AI trả 5xx', async () => {
    process.env.CLOUDFLARE_CHAT_FALLBACK_MODEL = '@cf/fallback/model';
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('upstream', { status: 503 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            result: { choices: [{ message: { content: 'ok' } }] },
          }),
          { status: 200 },
        ),
      );

    const service = new CloudflareAiService();
    const result = await service.chatWithUsage([
      { role: 'user', content: 'ping' },
    ]);

    expect(result?.text).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      'qwen3.8-27b',
    );
    expect(String(fetchMock.mock.calls[1][0])).toContain(
      '@cf/fallback/model',
    );
  });

  it('dùng fallback model khi 429 capacity', async () => {
    process.env.CLOUDFLARE_CHAT_FALLBACK_MODEL = '@cf/fallback/model';
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          '{"errors":[{"message":"AiError: Capacity temporarily exceeded"}]}',
          { status: 429 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            result: { choices: [{ message: { content: 'ok' } }] },
          }),
          { status: 200 },
        ),
      );

    const service = new CloudflareAiService();
    const result = await service.chatWithUsage([
      { role: 'user', content: 'ping' },
    ]);

    expect(result?.text).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain(
      '@cf/fallback/model',
    );
  });

  it('mở circuit breaker khi quota 429', async () => {
    jest.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response('{"errors":[{"message":"quota"}]}', { status: 429 }),
    );

    const service = new CloudflareAiService();
    const result = await service.chatWithUsage([
      { role: 'user', content: 'ping' },
    ]);

    expect(result).toBeNull();
    expect(service.available).toBe(false);
  });
});
