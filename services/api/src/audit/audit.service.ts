// SPDX-License-Identifier: Apache-2.0
import { BadRequestException, Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { GENESIS_PREV_HASH, computeAuditHash } from './audit.hash';
import type { Queryable } from '../db/db.types';
import { AUDIT_STORE, InMemoryAuditStore } from './audit.store';
import type { AuditStore } from './audit.store';
import type {
  AuditRecord,
  AuditSearchFilters,
  AuditSearchResult,
  AuditVerifyResult,
  NewAuditRecord,
} from './audit.types';

// Nhật ký chỉ ghi thêm: không sửa, không xóa. Sửa bản ghi sẽ làm lệch hash
// và bị phát hiện khi kiểm tra chuỗi. Kho mặc định là Postgres (xem
// audit.module.ts); bộ nhớ chỉ dùng khi khởi tạo thủ công trong kiểm thử.
const MAX_SEARCH_LIMIT = 200;

function optionalText(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (typeof value !== 'string') {
    throw new BadRequestException(`${field} phải là chuỗi.`);
  }
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

function optionalDate(value: unknown, field: string): string | undefined {
  const text = optionalText(value, field);
  if (text === undefined) {
    return undefined;
  }
  if (Number.isNaN(Date.parse(text))) {
    throw new BadRequestException(`${field} phải là thời gian hợp lệ.`);
  }
  return text;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);
  // Store là tham số tùy chọn, mặc định bộ nhớ: kiểm thử đơn vị cũ không cần
  // truyền gì thêm. Khi chạy trong NestJS, mô-đun tiêm kho Postgres.
  constructor(
    @Optional()
    @Inject(AUDIT_STORE)
    private readonly store: AuditStore = new InMemoryAuditStore(),
  ) {}

  async append(
    input: NewAuditRecord,
    client?: Queryable,
  ): Promise<AuditRecord> {
    return this.store.append(input, client);
  }

  async getAll(): Promise<AuditRecord[]> {
    return this.store.getAll();
  }

  async latest(): Promise<AuditRecord | null> {
    return this.store.latest();
  }

  // Tìm kiếm audit có phân trang, mới nhất trước. Dùng cho màn hình tra cứu
  // và điều tra sự cố; không thay đổi chuỗi hash.
  protected normalizeSearchFilters(
    filters: AuditSearchFilters,
  ): AuditSearchFilters {
    const limit = filters.limit ?? 50;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_SEARCH_LIMIT) {
      throw new BadRequestException(
        `limit phải là số nguyên từ 1 đến ${MAX_SEARCH_LIMIT}.`,
      );
    }
    const offset = filters.offset ?? 0;
    if (!Number.isInteger(offset) || offset < 0) {
      throw new BadRequestException('offset phải là số nguyên không âm.');
    }
    const from = optionalDate(filters.from, 'from');
    const to = optionalDate(filters.to, 'to');
    if (from && to && Date.parse(from) > Date.parse(to)) {
      throw new BadRequestException('from phải nhỏ hơn hoặc bằng to.');
    }
    return {
      q: optionalText(filters.q, 'q'),
      actor: optionalText(filters.actor, 'actor'),
      action: optionalText(filters.action, 'action'),
      orderId: optionalText(filters.orderId, 'orderId'),
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
      limit,
      offset,
    };
  }

  async search(filters: AuditSearchFilters): Promise<AuditSearchResult> {
    const normalized = this.normalizeSearchFilters(filters);
    try {
      return await this.store.search(normalized);
    } catch (error) {
      this.logger.error(
        `Tìm kiếm audit lỗi: ${
          error instanceof Error ? error.stack ?? error.message : String(error)
        }`,
      );
      throw error;
    }
  }

  async verify(): Promise<AuditVerifyResult> {
    const records = await this.store.getAll();
    let prevHash = GENESIS_PREV_HASH;
    for (const record of records) {
      if (record.prevHash !== prevHash) {
        return { valid: false, checked: records.length, brokenAt: record.seq };
      }
      const { hash, ...rest } = record;
      if (computeAuditHash(rest) !== hash) {
        return { valid: false, checked: records.length, brokenAt: record.seq };
      }
      prevHash = record.hash;
    }
    return { valid: true, checked: records.length, brokenAt: null };
  }
}
