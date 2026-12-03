// SPDX-License-Identifier: Apache-2.0
import { GENESIS_PREV_HASH, computeAuditHash } from './audit.hash';
import type {
  AuditRecord,
  AuditSearchFilters,
  AuditSearchResult,
  NewAuditRecord,
} from './audit.types';
import type { Queryable, Transactional } from '../db/db.types';

export const AUDIT_STORE = 'AUDIT_STORE';

// Kho nhật ký audit. InMemory dùng cho kiểm thử đơn vị; Postgres là kho mặc
// định khi chạy thật. Cả hai đều phải giữ đúng ngữ nghĩa chuỗi hash: số thứ
// tự tăng dần, prevHash nối đúng bản ghi trước.
export interface AuditStore {
  // client dùng để ghi cùng transaction với nghiệp vụ; không truyền thì
  // store tự mở giao dịch riêng.
  append(input: NewAuditRecord, client?: Queryable): Promise<AuditRecord>;
  getAll(): Promise<AuditRecord[]>;
  latest(): Promise<AuditRecord | null>;
  search(filters: AuditSearchFilters): Promise<AuditSearchResult>;
}

// Dựng bản ghi đầy đủ từ số thứ tự, prevHash và đầu vào. Thời điểm at được
// chuẩn hóa về dạng ISO có mili giây, vì giá trị lưu vào TIMESTAMPTZ rồi đọc
// ra sẽ ở đúng dạng này; chuẩn hóa trước khi băm để verify() khớp tuyệt đối.
function buildRecord(
  seq: number,
  prevHash: string,
  input: NewAuditRecord,
): AuditRecord {
  const base = {
    seq,
    at: new Date(input.at ?? new Date().toISOString()).toISOString(),
    actor: input.actor,
    role: input.role,
    action: input.action,
    orderId: input.orderId,
    from: input.from ?? null,
    to: input.to ?? null,
    detail: input.detail ?? '',
    prevHash,
  };
  return { ...base, hash: computeAuditHash(base) };
}

export class InMemoryAuditStore implements AuditStore {
  private readonly records: AuditRecord[] = [];

  async append(
    input: NewAuditRecord,
    _client?: Queryable,
  ): Promise<AuditRecord> {
    const previous = this.records[this.records.length - 1];
    const record = buildRecord(
      this.records.length + 1,
      previous ? previous.hash : GENESIS_PREV_HASH,
      input,
    );
    this.records.push(record);
    return { ...record };
  }

  async getAll(): Promise<AuditRecord[]> {
    return this.records.map((record) => ({ ...record }));
  }

  async latest(): Promise<AuditRecord | null> {
    const record = this.records[this.records.length - 1];
    return record ? { ...record } : null;
  }

  async search(filters: AuditSearchFilters): Promise<AuditSearchResult> {
    const limit = filters.limit ?? 50;
    const offset = filters.offset ?? 0;
    const q = filters.q?.trim().toLowerCase();
    const actor = filters.actor?.trim().toLowerCase();
    const action = filters.action?.trim().toLowerCase();
    const orderId = filters.orderId?.trim();
    const from = filters.from ? Date.parse(filters.from) : null;
    const to = filters.to ? Date.parse(filters.to) : null;
    const matched = this.records
      .filter((record) => {
        if (actor && !record.actor.toLowerCase().includes(actor)) {
          return false;
        }
        if (action && !record.action.toLowerCase().includes(action)) {
          return false;
        }
        if (orderId && record.orderId !== orderId) {
          return false;
        }
        if (from !== null && Date.parse(record.at) < from) {
          return false;
        }
        if (to !== null && Date.parse(record.at) > to) {
          return false;
        }
        if (q) {
          const haystack =
            `${record.actor} ${record.action} ${record.orderId} ` +
            `${record.from ?? ''} ${record.to ?? ''} ${record.detail}`;
          if (!haystack.toLowerCase().includes(q)) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => b.seq - a.seq);
    return {
      items: matched.slice(offset, offset + limit).map((record) => ({ ...record })),
      total: matched.length,
      limit,
      offset,
    };
  }
}

export class PostgresAuditStore implements AuditStore {
  constructor(private readonly db: Transactional) {}

  // Ghi trong 1 giao dịch: lấy khóa advisory để tuần tự hóa mọi lần ghi,
  // rồi mới đọc bản ghi cuối chuỗi, băm và chèn. Chỉ khóa FOR UPDATE trên
  // hàng cuối là KHÔNG đủ: hai giao dịch có thể cùng đọc last=59 rồi cùng
  // chèn seq=60 (đã gây 500 duplicate key khi seed chạy cùng relay audit).
  // Khóa advisory giữ tới hết giao dịch nên hai lần ghi không xen nhau được.
  async append(
    input: NewAuditRecord,
    client?: Queryable,
  ): Promise<AuditRecord> {
    const write = async (runner: Queryable): Promise<AuditRecord> => {
      // Tuần tự hóa mọi lần ghi audit trong DB.
      // pg-mem trong kiểm thử không có hàm này nên bỏ qua khi NODE_ENV=test
      // (kiểm thử chạy đơn luồng, không có race).
      if (process.env.NODE_ENV !== 'test') {
        await runner.query('SELECT pg_advisory_xact_lock(727001)');
      }
      // Relay audit có thể retry sau khi đã append nhưng chưa markProcessed.
      // source_event_id + unique index bảo đảm không tạo bản ghi trùng.
      if (input.sourceEventId !== undefined) {
        const existing = await runner.query(
          `SELECT seq, at, actor, role, action, order_id, from_state, to_state,
                  detail, prev_hash, hash
             FROM audit_log
            WHERE source_event_id = $1
            LIMIT 1`,
          [input.sourceEventId],
        );
        const existingRow = (existing.rows as Array<Record<string, unknown>>)[0];
        if (existingRow) {
          return mapAuditRow(existingRow);
        }
      }
      const last = await runner.query(
        'SELECT seq, hash FROM audit_log ORDER BY seq DESC LIMIT 1 FOR UPDATE',
      );
      // pg trả cột BIGINT về dạng chuỗi (vì số nguyên 64-bit vượt quá số
      // an toàn của JS), còn pg-mem trong kiểm thử trả về dạng số. Không
      // ép kiểu thì "5" + 1 thành "51" rồi "511"... và tới lần ghi thứ 20
      // thì tràn BIGINT thật (lỗi 22003 khi seed đơn trên Postgres thật).
      const lastRow = (last.rows as Array<{ seq: number | string; hash: string }>)[0];
      const prevHash = lastRow ? lastRow.hash : GENESIS_PREV_HASH;
      const seq = lastRow ? Number(lastRow.seq) + 1 : 1;
      const record = buildRecord(seq, prevHash, input);
      if (input.sourceEventId === undefined) {
        await runner.query(
          `INSERT INTO audit_log
            (seq, at, actor, role, action, order_id, from_state, to_state,
             detail, prev_hash, hash, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            record.seq,
            record.at,
            record.actor,
            record.role,
            record.action,
            record.orderId,
            record.from,
            record.to,
            record.detail,
            record.prevHash,
            record.hash,
            record.at,
          ],
        );
      } else {
        await runner.query(
          `INSERT INTO audit_log
            (seq, at, actor, role, action, order_id, from_state, to_state,
             detail, prev_hash, hash, created_at, source_event_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
          [
            record.seq,
            record.at,
            record.actor,
            record.role,
            record.action,
            record.orderId,
            record.from,
            record.to,
            record.detail,
            record.prevHash,
            record.hash,
            record.at,
            input.sourceEventId,
          ],
        );
      }
      return record;
    };
    if (client) {
      return write(client);
    }
    // Store tự mở giao dịch: hai lần ghi đồng thời vẫn có thể cùng tính ra
    // một seq khi khóa advisory không có tác dụng (ví dụ pg-mem). Gặp 23505
    // thì thử lại: lần sau đọc lại hàng cuối đã có seq mới nên không trùng
    // nữa. Không retry khi gọi kèm client ngoài vì INSERT lỗi đã hủy giao
    // dịch đó.
    let lastError: unknown;
    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        return await this.db.withTransaction(write);
      } catch (error) {
        if ((error as { code?: unknown })?.code !== '23505' || attempt === 5) {
          throw error;
        }
        lastError = error;
      }
    }
    throw lastError;
  }

  async getAll(): Promise<AuditRecord[]> {
    const result = await this.db.query(
      `SELECT seq, at, actor, role, action, order_id, from_state, to_state,
              detail, prev_hash, hash
         FROM audit_log ORDER BY seq ASC`,
    );
    return (result.rows as Array<Record<string, unknown>>).map(mapAuditRow);
  }

  async latest(): Promise<AuditRecord | null> {
    const result = await this.db.query(
      `SELECT seq, at, actor, role, action, order_id, from_state, to_state,
              detail, prev_hash, hash
         FROM audit_log ORDER BY seq DESC LIMIT 1`,
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;
    return row ? mapAuditRow(row) : null;
  }

  async search(filters: AuditSearchFilters): Promise<AuditSearchResult> {
    const limit = filters.limit ?? 50;
    const offset = filters.offset ?? 0;
    const conditions: string[] = [];
    const params: unknown[] = [];
    const add = (condition: (placeholder: string) => string, value: unknown) => {
      params.push(value);
      conditions.push(condition(`$${params.length}`));
    };
    if (filters.q) {
      add(
        (p) =>
          `(actor ILIKE ${p} OR action ILIKE ${p} OR order_id ILIKE ${p} ` +
          `OR detail ILIKE ${p} OR from_state ILIKE ${p} OR to_state ILIKE ${p})`,
        `%${filters.q}%`,
      );
    }
    if (filters.actor) {
      add((p) => `actor ILIKE ${p}`, `%${filters.actor}%`);
    }
    if (filters.action) {
      add((p) => `action ILIKE ${p}`, `%${filters.action}%`);
    }
    if (filters.orderId) {
      add((p) => `order_id = ${p}`, filters.orderId);
    }
    if (filters.from) {
      add((p) => `at >= ${p}::timestamptz`, filters.from);
    }
    if (filters.to) {
      add((p) => `at <= ${p}::timestamptz`, filters.to);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const count = await this.db.query(
      `SELECT count(*)::int AS total FROM audit_log ${where}`,
      params,
    );
    const total = Number(
      (count.rows[0] as { total?: number | string } | undefined)?.total ?? 0,
    );
    params.push(limit, offset);
    const result = await this.db.query(
      `SELECT seq, at, actor, role, action, order_id, from_state, to_state,
              detail, prev_hash, hash
         FROM audit_log
         ${where}
        ORDER BY seq DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return {
      items: (result.rows as Array<Record<string, unknown>>).map(mapAuditRow),
      total,
      limit,
      offset,
    };
  }
}

// Một hàng TIMESTAMPTZ đọc từ Postgres trả về đối tượng Date; chuẩn hóa về
// chuỗi ISO để khớp đúng dạng at đã băm lúc ghi. Cột seq là BIGINT nên pg
// trả về dạng chuỗi, ép về số để khớp kiểu AuditRecord.
export function mapAuditRow(row: Record<string, unknown>): AuditRecord {
  const at = row.at instanceof Date ? row.at.toISOString() : String(row.at);
  return {
    seq: Number(row.seq),
    at,
    actor: row.actor as string,
    role: row.role as string,
    action: row.action as string,
    // Mọi lần ghi qua append đều đưa orderId (kiểu NewAuditRecord bắt buộc),
    // nên cột này thực tế không bao giờ null dù migration để nullable.
    orderId: row.order_id as string,
    from: (row.from_state as string | null) ?? null,
    to: (row.to_state as string | null) ?? null,
    detail: row.detail as string,
    prevHash: row.prev_hash as string,
    hash: row.hash as string,
  };
}
