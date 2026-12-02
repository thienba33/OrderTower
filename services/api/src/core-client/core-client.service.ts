// SPDX-License-Identifier: Apache-2.0
import { Injectable } from '@nestjs/common';
import type { NewAuditRecord } from '../audit/audit.types';

export interface CoreAuditIngest extends NewAuditRecord {
  // OMS dùng id âm để tránh trùng source_event_id với outbox nội bộ core.
  sourceEventId: number;
}

// Client HTTP tối thiểu từ OMS sang core-api cho các nghiệp vụ Tier 1.
// Hiện chỉ có audit ingest; workflow/approval/storage sẽ chuyển dần.
@Injectable()
export class CoreClientService {
  private readonly baseUrl = (
    process.env.CORE_API_URL ?? 'http://core-api:3001/api'
  ).replace(/\/+$/, '');
  private readonly token = (process.env.INTERNAL_API_TOKEN ?? '').trim();

  async ingestAudit(input: CoreAuditIngest): Promise<void> {
    if (!this.token) {
      throw new Error('Thiếu INTERNAL_API_TOKEN để gọi core-api.');
    }
    const response = await fetch(`${this.baseUrl}/audit/ingest`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-internal-token': this.token,
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(
        `core audit ingest trả ${response.status}${body ? `: ${body.slice(0, 200)}` : ''}`,
      );
    }
  }
}
