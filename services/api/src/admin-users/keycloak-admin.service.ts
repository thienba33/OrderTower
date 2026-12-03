// SPDX-License-Identifier: Apache-2.0
import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  AssignRoleInput,
  KeycloakUserRoles,
  KeycloakUserSummary,
} from './admin-users.types';

interface TokenCache {
  value: string;
  expiresAt: number;
}

function requiredText(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BadRequestException(`${field} phải là chuỗi không rỗng.`);
  }
  return value.trim();
}

@Injectable()
export class KeycloakAdminService {
  private readonly logger = new Logger(KeycloakAdminService.name);
  private readonly baseUrl = (
    process.env.KEYCLOAK_INTERNAL_URL ??
    process.env.KEYCLOAK_URL ??
    'http://keycloak:8080'
  ).replace(/\/+$/, '');
  private readonly realm = process.env.KEYCLOAK_REALM ?? 'ordertower';
  private readonly clientId = 'ordertower-service';
  private readonly clientSecret = (
    process.env.ORDERTOWER_SERVICE_CLIENT_SECRET ?? ''
  ).trim();
  private token: TokenCache | null = null;

  async listUsers(
    search: string | undefined,
    first = 0,
    max = 50,
  ): Promise<KeycloakUserSummary[]> {
    if (!Number.isInteger(first) || first < 0) {
      throw new BadRequestException('first phải là số nguyên không âm.');
    }
    if (!Number.isInteger(max) || max < 1 || max > 100) {
      throw new BadRequestException('max phải là số nguyên từ 1 đến 100.');
    }
    const params = new URLSearchParams({
      first: String(first),
      max: String(max),
      briefRepresentation: 'true',
    });
    const term = search?.trim();
    if (term) {
      params.set('search', term);
    }
    const users = await this.adminFetch<Array<Record<string, unknown>>>(
      `/users?${params.toString()}`,
    );
    return users.map((user) => ({
      id: String(user.id ?? ''),
      username: String(user.username ?? ''),
      email: typeof user.email === 'string' ? user.email : null,
      firstName: typeof user.firstName === 'string' ? user.firstName : null,
      lastName: typeof user.lastName === 'string' ? user.lastName : null,
      enabled: user.enabled !== false,
      createdTimestamp:
        typeof user.createdTimestamp === 'number'
          ? user.createdTimestamp
          : null,
    }));
  }

  async getRoles(userId: string): Promise<KeycloakUserRoles> {
    const id = requiredText(userId, 'userId');
    const mapping = await this.adminFetch<{
      realmMappings?: Array<{ name?: string }>;
      clientMappings?: Record<
        string,
        { mappings?: Array<{ name?: string }> }
      >;
    }>(`/users/${encodeURIComponent(id)}/role-mappings`);
    const clients: Record<string, string[]> = {};
    for (const [client, value] of Object.entries(
      mapping.clientMappings ?? {},
    )) {
      clients[client] = (value.mappings ?? [])
        .map((role) => role.name)
        .filter((name): name is string => typeof name === 'string');
    }
    return {
      realm: (mapping.realmMappings ?? [])
        .map((role) => role.name)
        .filter((name): name is string => typeof name === 'string'),
      clients,
    };
  }

  async assignClientRole(
    userId: string,
    input: AssignRoleInput,
  ): Promise<KeycloakUserRoles> {
    return this.changeClientRole(userId, input, 'assign');
  }

  async removeClientRole(
    userId: string,
    input: AssignRoleInput,
  ): Promise<KeycloakUserRoles> {
    return this.changeClientRole(userId, input, 'remove');
  }

  private async changeClientRole(
    userId: string,
    input: AssignRoleInput,
    action: 'assign' | 'remove',
  ): Promise<KeycloakUserRoles> {
    const id = requiredText(userId, 'userId');
    const clientId = (input.clientId ?? 'ordertower-web').trim();
    const roleName = requiredText(input.role, 'role');
    const clients = await this.adminFetch<Array<{ id?: string }>>(
      `/clients?clientId=${encodeURIComponent(clientId)}`,
    );
    const client = clients[0];
    if (!client?.id) {
      throw new NotFoundException(`Không tìm thấy client ${clientId}.`);
    }
    const role = await this.adminFetch<Record<string, unknown>>(
      `/clients/${encodeURIComponent(client.id)}/roles/${encodeURIComponent(roleName)}`,
    );
    await this.adminFetch(
      `/users/${encodeURIComponent(id)}/role-mappings/clients/${encodeURIComponent(client.id)}`,
      {
        method: action === 'assign' ? 'POST' : 'DELETE',
        body: JSON.stringify([role]),
      },
    );
    return this.getRoles(id);
  }

  private async adminFetch<T = unknown>(
    path: string,
    init: RequestInit = {},
  ): Promise<T> {
    const token = await this.getToken();
    const response = await this.request(path, init, token);
    if (response.status === 401) {
      this.token = null;
      const retried = await this.request(path, init, await this.getToken());
      return this.parse<T>(retried, path);
    }
    return this.parse<T>(response, path);
  }

  private async request(
    path: string,
    init: RequestInit,
    token: string,
  ): Promise<Response> {
    try {
      return await fetch(
        `${this.baseUrl}/admin/realms/${this.realm}${path}`,
        {
          ...init,
          headers: {
            authorization: `Bearer ${token}`,
            ...(init.body ? { 'content-type': 'application/json' } : {}),
            ...(init.headers ?? {}),
          },
          signal: AbortSignal.timeout(5000),
        },
      );
    } catch (error) {
      throw new ServiceUnavailableException(
        `Không gọi được Keycloak Admin API: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async parse<T>(response: Response, path: string): Promise<T> {
    if (response.status === 404) {
      throw new NotFoundException('Không tìm thấy tài nguyên Keycloak.');
    }
    if (response.status === 409) {
      throw new BadRequestException('Keycloak từ chối do xung đột dữ liệu.');
    }
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      this.logger.warn(`Keycloak Admin ${path} trả ${response.status}: ${body}`);
      throw new BadGatewayException(
        `Keycloak Admin API trả ${response.status}.`,
      );
    }
    if (response.status === 204) {
      return undefined as T;
    }
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  private async getToken(): Promise<string> {
    if (this.token && Date.now() < this.token.expiresAt - 30_000) {
      return this.token.value;
    }
    if (!this.clientSecret) {
      throw new ServiceUnavailableException(
        'Thiếu ORDERTOWER_SERVICE_CLIENT_SECRET để gọi Keycloak Admin API.',
      );
    }
    let response: Response;
    try {
      response = await fetch(
        `${this.baseUrl}/realms/${this.realm}/protocol/openid-connect/token`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            grant_type: 'client_credentials',
            client_id: this.clientId,
            client_secret: this.clientSecret,
          }),
          signal: AbortSignal.timeout(5000),
        },
      );
    } catch (error) {
      throw new ServiceUnavailableException(
        `Không lấy được service token: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new ServiceUnavailableException(
        `Keycloak service token trả ${response.status}: ${body.slice(0, 200)}`,
      );
    }
    const body = (await response.json()) as {
      access_token?: unknown;
      expires_in?: unknown;
    };
    if (typeof body.access_token !== 'string' || body.access_token === '') {
      throw new ServiceUnavailableException(
        'Keycloak service token thiếu access_token.',
      );
    }
    const expiresIn =
      typeof body.expires_in === 'number' && body.expires_in > 0
        ? body.expires_in
        : 60;
    this.token = {
      value: body.access_token,
      expiresAt: Date.now() + expiresIn * 1000,
    };
    return this.token.value;
  }
}
