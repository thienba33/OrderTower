// SPDX-License-Identifier: Apache-2.0
import { OmsClientService } from './oms-client.service';

describe('OmsClientService', () => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.OMS_API_URL;
  const originalToken = process.env.INTERNAL_API_TOKEN;

  beforeEach(() => {
    process.env.OMS_API_URL = 'http://oms.test/api';
    process.env.INTERNAL_API_TOKEN = 'secret';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.OMS_API_URL;
    else process.env.OMS_API_URL = originalUrl;
    if (originalToken === undefined) delete process.env.INTERNAL_API_TOKEN;
    else process.env.INTERNAL_API_TOKEN = originalToken;
  });

  it('gọi endpoint nội bộ OMS kèm token', async () => {
    const fetchMock = jest.fn(
      async (_url: string, _init?: RequestInit) => ({
        ok: true,
        status: 200,
        text: async () => '{"exists":true}',
      }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;
    const client = new OmsClientService();
    await expect(client.orderExists('DH-1')).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://oms.test/api/internal/orders/exists',
      expect.objectContaining({
        headers: expect.objectContaining({ 'x-internal-token': 'secret' }),
      }),
    );
  });

  it('ném lỗi khi OMS trả non-2xx', async () => {
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 403,
      text: async () => 'forbidden',
    })) as unknown as typeof fetch;
    const client = new OmsClientService();
    await expect(client.orderDeadlines()).rejects.toThrow('403');
  });
});
