// SPDX-License-Identifier: Apache-2.0
import { Injectable, Optional } from '@nestjs/common';
import type { Queryable } from '../db/db.types';
import { DbService } from '../db/db.service';
import { CoreClientService } from '../core-client/core-client.service';
import { TenantContextService } from '../tenant/tenant-context.service';
import { AuditService } from './audit.service';
import type { AuditStore } from './audit.store';
import type {
  AuditRecord,
  AuditSearchFilters,
  AuditSearchResult,
  AuditVerifyResult,
  NewAuditRecord,
} from './audit.types';

// AuditService cho OMS: thay vì ghi trực tiếp audit_log (schema core), ghi
// event vào oms.audit_outbox trong cùng transaction nghiệp vụ. Publisher của
// OMS đẩy event sang core /api/audit/ingest; core append vào chuỗi hash.
// Nhờ vậy OMS không cần quyền ghi audit_log và có thể tách database ở bước sau.
//
// getAll/verify kế thừa AuditService/store để đọc audit đã hợp nhất; trong
// giai đoạn chung DB, store đọc core.audit_log qua search_path.
@Injectable()
export class OutboxAuditService extends AuditService {
  constructor(
    store: AuditStore,
    private readonly db: DbService,
    @Optional() private readonly tenant?: TenantContextService,
    @Optional() private readonly core?: CoreClientService,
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
      `INSERT INTO audit_outbox (payload)
       VALUES ($1)`,
      [
        JSON.stringify({
          ...input,
          at,
          tenantId: this.tenant?.getTenantId(),
        }),
      ],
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

  override async getAll(): Promise<AuditRecord[]> {
    return this.core ? this.core.listAudit() : super.getAll();
  }

  override async search(
    filters: AuditSearchFilters,
  ): Promise<AuditSearchResult> {
    const normalized = this.normalizeSearchFilters(filters);
    return this.core
      ? this.core.searchAudit(normalized)
      : super.search(normalized);
  }

  override async verify(): Promise<AuditVerifyResult> {
    return this.core ? this.core.verifyAudit() : super.verify();
  }
}
