// SPDX-License-Identifier: Apache-2.0
import { Injectable } from '@nestjs/common';
import type { Queryable } from '../db/db.types';
import { DbService } from '../db/db.service';
import { AuditService } from './audit.service';
import type { AuditStore } from './audit.store';
import type { AuditRecord, NewAuditRecord } from './audit.types';

// AuditService cho OMS: thay vì ghi trực tiếp audit_log (schema core), ghi
// event `audit.record` vào outbox trong cùng transaction nghiệp vụ. Core
// relay đọc event và append vào chuỗi hash. Nhờ vậy OMS không cần quyền ghi
// audit_log và có thể tách database ở bước sau.
//
// getAll/verify kế thừa AuditService/store để đọc audit đã hợp nhất; trong
// giai đoạn chung DB, store đọc core.audit_log qua search_path.
@Injectable()
export class OutboxAuditService extends AuditService {
  constructor(
    store: AuditStore,
    private readonly db: DbService,
  ) {
    super(store);
  }

  override async append(
    input: NewAuditRecord,
    client?: Queryable,
  ): Promise<AuditRecord> {
    const at = new Date(input.at ?? new Date().toISOString()).toISOString();
    const runner = client ?? this.db;
    await runner.query(
      `INSERT INTO outbox_events
         (event_type, aggregate_type, aggregate_id, payload)
       VALUES ('audit.record', 'audit', $1, $2)`,
      [input.orderId, JSON.stringify({ ...input, at })],
    );
    // Caller production không dùng giá trị trả về; seq/hash thật do core
    // relay tính. Trả bản ghi tạm để giữ đúng contract AuditRecord.
    return {
      seq: 0,
      at,
      actor: input.actor,
      role: input.role,
      action: input.action,
      orderId: input.orderId,
      from: input.from ?? null,
      to: input.to ?? null,
      detail: input.detail ?? '',
      prevHash: '',
      hash: '',
    };
  }
}
