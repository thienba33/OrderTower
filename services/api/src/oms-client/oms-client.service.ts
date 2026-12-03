// SPDX-License-Identifier: Apache-2.0
import { Injectable } from '@nestjs/common';
import type { Caller } from '../auth/auth.types';
import type { WorkflowDefinition } from '../workflow/workflow.types';

// Client ngược từ core-api sang OMS cho các kiểm tra dữ liệu OMS
// (workflow task, storage). Dùng INTERNAL_API_TOKEN.
@Injectable()
export class OmsClientService {
  private readonly baseUrl = (
    process.env.OMS_API_URL ?? 'http://oms-api:3002/api'
  ).replace(/\/+$/, '');
  private readonly token = (process.env.INTERNAL_API_TOKEN ?? '').trim();

  async orderExists(orderId: string): Promise<boolean> {
    const result = await this.post<{ exists: boolean }>(
      '/internal/orders/exists',
      { orderId },
    );
    return result.exists;
  }

  async orderDeadlines(): Promise<Array<{ id: string; deadline: string }>> {
    const result = await this.post<{
      items: Array<{ id: string; deadline: string }>;
    }>('/internal/orders/deadlines', {});
    return result.items;
  }

  async driverOrderIds(username: string): Promise<string[]> {
    const result = await this.post<{ orderIds: string[] }>(
      '/internal/orders/driver-ids',
      { username },
    );
    return result.orderIds;
  }

  async driverOwnsOrder(orderId: string, username: string): Promise<boolean> {
    const result = await this.post<{ owns: boolean }>(
      '/internal/orders/driver-owns',
      { orderId, username },
    );
    return result.owns;
  }

  async importWorkflowDefinition(
    definition: WorkflowDefinition,
    caller: Caller,
  ): Promise<WorkflowDefinition> {
    return this.post<WorkflowDefinition>(
      '/internal/workflow/definitions/import',
      { definition, caller },
    );
  }

  async setWorkflowActiveVersion(
    definitionId: string,
    version: string,
    caller: Caller,
  ): Promise<void> {
    await this.post('/internal/workflow/definitions/active', {
      definitionId,
      version,
      caller,
    });
  }

  private async post<T>(path: string, body: unknown): Promise<T> {
    if (!this.token) {
      throw new Error('Thiếu INTERNAL_API_TOKEN để gọi OMS.');
    }
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-internal-token': this.token,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(
        `OMS ${path} trả ${response.status}${text ? `: ${text.slice(0, 200)}` : ''}`,
      );
    }
    const text = await response.text();
    return (text ? JSON.parse(text) : null) as T;
  }
}
