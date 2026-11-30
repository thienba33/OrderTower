// SPDX-License-Identifier: Apache-2.0
import { OpenAiCompatibleAiService } from './openai-compatible-ai.service';

const original = {
  key: process.env.ASSISTANT_AI_API_KEY,
  base: process.env.ASSISTANT_AI_BASE_URL,
  model: process.env.ASSISTANT_AI_MODEL,
  fallback: process.env.ASSISTANT_AI_FALLBACK_MODEL,
  allowPrivate: process.env.ASSISTANT_AI_ALLOW_PRIVATE_HOST,
};

describe('OpenAiCompatibleAiService', () => {
  beforeEach(() => {
    process.env.ASSISTANT_AI_API_KEY = 'test-key';
    process.env.ASSISTANT_AI_BASE_URL = 'https://api.test';
    process.env.ASSISTANT_AI_MODEL = 'deepseek-chat';
    delete process.env.ASSISTANT_AI_FALLBACK_MODEL;
    delete process.env.ASSISTANT_AI_ALLOW_PRIVATE_HOST;
  });

  afterEach(() => {
    jest.restoreAllMocks();
    for (const [key, value] of [
      ['ASSISTANT_AI_API_KEY', original.key],
      ['ASSISTANT_AI_BASE_URL', original.base],
      ['ASSISTANT_AI_MODEL', original.model],
      ['ASSISTANT_AI_FALLBACK_MODEL', original.fallback],
      ['ASSISTANT_AI_ALLOW_PRIVATE_HOST', original.allowPrivate],
    ] as const) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  it('gọi /chat/completions và trả text + usage', async () => {
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: 'Xin chào' } }],
            usage: { prompt_tokens: 7, completion_tokens: 3 },
          }),
          { status: 200 },
        ),
      );

    const service = new OpenAiCompatibleAiService();
    const result = await service.chatWithUsage([
      { role: 'user', content: 'ping' },
    ]);

    expect(result?.text).toBe('Xin chào');
    expect(result?.usage).toEqual({
      promptTokens: 7,
      completionTokens: 3,
      neurons: 0,
    });
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      'https://api.test/chat/completions',
    );
    expect(service.providerName).toBe('openai-compatible');
  });

  it('tắt provider nếu thiếu key/model/base URL', () => {
    delete process.env.ASSISTANT_AI_API_KEY;
    expect(new OpenAiCompatibleAiService().enabled).toBe(false);
    process.env.ASSISTANT_AI_API_KEY = 'test-key';
    process.env.ASSISTANT_AI_BASE_URL = 'http://localhost:1234';
    expect(new OpenAiCompatibleAiService().enabled).toBe(false);
  });

  it('chặn private host/IPv6 và URL có credential', () => {
    for (const base of [
      'https://127.0.0.1/v1',
      'https://10.0.0.5/v1',
      'https://169.254.169.254/v1',
      'https://[::1]/v1',
      'https://user:pass@api.test/v1',
    ]) {
      process.env.ASSISTANT_AI_BASE_URL = base;
      expect(new OpenAiCompatibleAiService().enabled).toBe(false);
    }
  });

  it('cho phép HTTP/private host khi bật allow-private', () => {
    process.env.ASSISTANT_AI_BASE_URL = 'http://ollama:11434/v1';
    process.env.ASSISTANT_AI_ALLOW_PRIVATE_HOST = 'true';
    expect(new OpenAiCompatibleAiService().enabled).toBe(true);
  });

  it('không retry quota 429', async () => {
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () =>
        new Response(
          '{"error":{"message":"insufficient quota"}}',
          { status: 429 },
        ),
      );

    const service = new OpenAiCompatibleAiService();
    const result = await service.chatWithUsage([
      { role: 'user', content: 'ping' },
    ]);

    expect(result).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(service.available).toBe(false);
  });

  it('không retry lỗi xác thực 401', async () => {
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () =>
        new Response('{"error":{"message":"invalid api key"}}', {
          status: 401,
        }),
      );

    const service = new OpenAiCompatibleAiService();
    const result = await service.chatWithUsage([
      { role: 'user', content: 'ping' },
    ]);

    expect(result).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(service.available).toBe(false);
  });

  it('retry một lần khi 5xx rồi thành công', async () => {
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('upstream error', { status: 503 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ choices: [{ message: { content: 'ok' } }] }),
          { status: 200 },
        ),
      );

    const service = new OpenAiCompatibleAiService();
    const result = await service.chatWithUsage([
      { role: 'user', content: 'ping' },
    ]);

    expect(result?.text).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retry capacity 429 bằng fallback model', async () => {
    process.env.ASSISTANT_AI_FALLBACK_MODEL = 'fallback-model';
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response('{"error":{"message":"capacity temporarily exceeded"}}', {
          status: 429,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [{ message: { content: 'ok' } }],
          }),
          { status: 200 },
        ),
      );

    const service = new OpenAiCompatibleAiService();
    const result = await service.chatWithUsage([
      { role: 'user', content: 'ping' },
    ]);

    expect(result?.text).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondBody = JSON.parse(
      String(fetchMock.mock.calls[1][1]?.body),
    ) as { model?: string };
    expect(secondBody.model).toBe('fallback-model');
  });
});
