// SPDX-License-Identifier: Apache-2.0
import { KeycloakAdminService } from './keycloak-admin.service';

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async (): Promise<string> => JSON.stringify(body),
    json: async (): Promise<unknown> => body,
  };
}

describe('KeycloakAdminService', () => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.KEYCLOAK_INTERNAL_URL;
  const originalSecret = process.env.ORDERTOWER_SERVICE_CLIENT_SECRET;

  beforeEach(() => {
    process.env.KEYCLOAK_INTERNAL_URL = 'http://keycloak.test';
    process.env.ORDERTOWER_SERVICE_CLIENT_SECRET = 'service-secret';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalUrl === undefined) {
      delete process.env.KEYCLOAK_INTERNAL_URL;
    } else {
      process.env.KEYCLOAK_INTERNAL_URL = originalUrl;
    }
    if (originalSecret === undefined) {
      delete process.env.ORDERTOWER_SERVICE_CLIENT_SECRET;
    } else {
      process.env.ORDERTOWER_SERVICE_CLIENT_SECRET = originalSecret;
    }
  });

  it('lấy service token một lần và cache khi list users', async () => {
    const calls: string[] = [];
    global.fetch = jest.fn(async (url: string) => {
      calls.push(String(url));
      if (String(url).endsWith('/protocol/openid-connect/token')) {
        return jsonResponse({ access_token: 'service-token', expires_in: 300 });
      }
      return jsonResponse([
        {
          id: 'u-1',
          username: 'demo.dispatcher',
          email: 'demo@example.test',
          enabled: true,
        },
      ]);
    }) as unknown as typeof fetch;

    const service = new KeycloakAdminService();
    const first = await service.listUsers('demo', 0, 10);
    const second = await service.listUsers('demo', 0, 10);

    expect(first).toEqual([
      {
        id: 'u-1',
        username: 'demo.dispatcher',
        email: 'demo@example.test',
        firstName: null,
        lastName: null,
        enabled: true,
        createdTimestamp: null,
      },
    ]);
    expect(second).toHaveLength(1);
    expect(calls.filter((url) => url.endsWith('/token'))).toHaveLength(1);
    expect(calls[1]).toContain('/admin/realms/ordertower/users?');
    const init = (global.fetch as jest.Mock).mock.calls[1][1] as RequestInit;
    expect(init.headers).toMatchObject({
      authorization: 'Bearer service-token',
    });
  });

  it('gán client role rồi trả role mappings mới', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      if (String(url).endsWith('/token')) {
        return jsonResponse({ access_token: 'service-token', expires_in: 300 });
      }
      if (String(url).includes('/clients?clientId=ordertower-web')) {
        return jsonResponse([{ id: 'web-id' }]);
      }
      if (String(url).includes('/clients/web-id/roles/dispatcher')) {
        return jsonResponse({ id: 'role-id', name: 'dispatcher' });
      }
      if (String(url).includes('/role-mappings/clients/web-id')) {
        return { ok: true, status: 204, text: async (): Promise<string> => '' };
      }
      if (String(url).includes('/users/u-1/role-mappings')) {
        return jsonResponse({
          realmMappings: [{ name: 'offline_access' }],
          clientMappings: {
            'ordertower-web': { mappings: [{ name: 'dispatcher' }] },
          },
        });
      }
      return jsonResponse({}, 404);
    }) as unknown as typeof fetch;

    const service = new KeycloakAdminService();
    const roles = await service.assignClientRole('u-1', {
      role: 'dispatcher',
    });
    expect(roles.clients['ordertower-web']).toEqual(['dispatcher']);
    expect(roles.realm).toEqual(['offline_access']);
    const assign = calls.find(
      (call) =>
        call.init?.method === 'POST' &&
        call.url.includes('/role-mappings/clients/web-id'),
    );
    expect(assign).toBeDefined();
    expect(JSON.parse(String(assign?.init?.body))).toEqual([
      { id: 'role-id', name: 'dispatcher' },
    ]);
  });

  it('trả 404 khi client không tồn tại', async () => {
    global.fetch = jest.fn(async (url: string) => {
      if (String(url).endsWith('/token')) {
        return jsonResponse({ access_token: 'service-token', expires_in: 300 });
      }
      return jsonResponse([]);
    }) as unknown as typeof fetch;
    const service = new KeycloakAdminService();
    await expect(
      service.assignClientRole('u-1', { role: 'dispatcher' }),
    ).rejects.toThrow('Không tìm thấy client');
  });
});
