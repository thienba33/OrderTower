// SPDX-License-Identifier: Apache-2.0
import { CoreClientService } from './core-client.service';

describe('CoreClientService', () => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.CORE_API_URL;
  const originalToken = process.env.INTERNAL_API_TOKEN;

  beforeEach(() => {
    process.env.CORE_API_URL = 'http://core.test/api';
    process.env.INTERNAL_API_TOKEN = 'secret-token';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalUrl === undefined) {
      delete process.env.CORE_API_URL;
    } else {
      process.env.CORE_API_URL = originalUrl;
    }
    if (originalToken === undefined) {
      delete process.env.INTERNAL_API_TOKEN;
    } else {
      process.env.INTERNAL_API_TOKEN = originalToken;
    }
  });

  it('gửi audit ingest kèm internal token', async () => {
    const fetchMock = jest.fn(
      async (_url: string, _init?: RequestInit) => ({
        ok: true,
        status: 200,
        text: async () => '',
      }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;
    const client = new CoreClientService();
    await client.ingestAudit({
      actor: 'seed',
      role: 'Quản trị viên',
      action: 'order.created',
      orderId: 'DH-6001',
      sourceEventId: -1,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://core.test/api/audit/ingest',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'x-internal-token': 'secret-token',
        }),
      }),
    );
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(String(init.body))).toMatchObject({
      orderId: 'DH-6001',
      sourceEventId: -1,
    });
  });

  it('ném lỗi khi core trả non-2xx', async () => {
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 401,
      text: async () => 'unauthorized',
    })) as unknown as typeof fetch;
    const client = new CoreClientService();
    await expect(
      client.ingestAudit({
        actor: 'seed',
        role: 'Quản trị viên',
        action: 'order.created',
        orderId: 'DH-6002',
        sourceEventId: -2,
      }),
    ).rejects.toThrow('401');
  });

  it('gửi bộ lọc audit search qua internal endpoint', async () => {
    const fetchMock = jest.fn(
      async (_url: string, _init?: RequestInit) => ({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({ items: [], total: 0, limit: 10, offset: 0 }),
      }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;
    const client = new CoreClientService();
    const result = await client.searchAudit({
      q: 'DH-1031',
      orderId: 'DH-1031',
      limit: 10,
      offset: 0,
    });
    expect(result.total).toBe(0);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://core.test/api/audit/internal/search',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'x-internal-token': 'secret-token',
        }),
      }),
    );
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(String(init.body))).toMatchObject({
      q: 'DH-1031',
      orderId: 'DH-1031',
      limit: 10,
    });
  });
});
