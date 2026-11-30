// SPDX-License-Identifier: Apache-2.0
import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import {
  INVENTORY_WRITE_ROLES,
  hasAnyRole,
} from '../auth/permissions';
import { DbService } from '../db/db.service';
import { InventoryService } from '../inventory/inventory.service';
import {
  canTransition,
  isDraftExpired,
} from './assistant-write-state';
import type {
  AssistantDraftStatus,
  AssistantRestockDraft,
} from './assistant.types';

const DRAFT_TTL_MS = 15 * 60_000;
const MAX_QUANTITY = 100_000;
const MAX_REASON_LENGTH = 200;

interface DraftRow {
  id: string;
  created_by: string;
  type: string;
  status: string;
  version: number;
  idempotency_key: string;
  payload: unknown;
  result: unknown;
  expires_at: string;
  confirmed_by: string | null;
  confirmed_at: string | null;
  cancelled_by: string | null;
  cancelled_at: string | null;
  applied_at: string | null;
  created_at: string;
  updated_at: string;
}

interface RestockPayload {
  sku: string;
  name: string;
  unit: string;
  quantity: number;
  reason: string | null;
  currentStock: number;
}

interface RestockResult {
  stockBefore: number;
  stockAfter: number;
}

function parseObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Bỏ qua dữ liệu hỏng; mapDraft sẽ fallback.
    }
  }
  return {};
}

function toIso(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString();
  }
  return typeof value === 'string' ? value : '';
}

function mapDraft(row: DraftRow, now = Date.now()): AssistantRestockDraft {
  const payload = parseObject(row.payload);
  const result = parseObject(row.result);
  const expiresAt = toIso(row.expires_at);
  const storedStatus = String(row.status);
  const status: AssistantDraftStatus =
    storedStatus === 'draft' && isDraftExpired(expiresAt, now)
      ? 'expired'
      : (storedStatus as AssistantDraftStatus);
  const stockAfter =
    typeof result.stockAfter === 'number' ? result.stockAfter : null;
  return {
    id: String(row.id),
    type: 'restock',
    status,
    version: Number(row.version),
    sku: String(payload.sku ?? ''),
    name: String(payload.name ?? ''),
    unit: String(payload.unit ?? ''),
    quantity: Number(payload.quantity ?? 0),
    reason:
      typeof payload.reason === 'string' ? payload.reason : null,
    currentStock: Number(payload.currentStock ?? 0),
    expiresAt,
    createdAt: toIso(row.created_at),
    confirmedAt: row.confirmed_at ? toIso(row.confirmed_at) : null,
    stockAfter,
  };
}

@Injectable()
export class AssistantWriteService {
  private readonly logger = new Logger(AssistantWriteService.name);

  constructor(
    private readonly db: DbService,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
  ) {}

  async proposeRestock(
    caller: Caller,
    conversationId: string,
    input: { sku?: unknown; quantity?: unknown; reason?: unknown },
  ): Promise<AssistantRestockDraft> {
    if (!hasAnyRole(caller.roles, INVENTORY_WRITE_ROLES)) {
      throw new ForbiddenException(
        'Cần quyền nhập kho để tạo đề xuất nhập hàng.',
      );
    }
    const skuInput =
      typeof input.sku === 'string' ? input.sku.trim() : '';
    if (skuInput === '' || skuInput.length > 64) {
      throw new BadRequestException('sku không hợp lệ.');
    }
    const quantity = input.quantity;
    if (
      typeof quantity !== 'number' ||
      !Number.isInteger(quantity) ||
      quantity <= 0 ||
      quantity > MAX_QUANTITY
    ) {
      throw new BadRequestException(
        `quantity phải là số nguyên từ 1 đến ${MAX_QUANTITY}.`,
      );
    }
    const reason =
      typeof input.reason === 'string' && input.reason.trim() !== ''
        ? input.reason.trim().slice(0, MAX_REASON_LENGTH)
        : null;
    const item =
      (await this.inventory.get(skuInput)) ??
      (await this.inventory.get(skuInput.toUpperCase()));
    if (!item) {
      throw new NotFoundException(
        `Không tìm thấy SKU ${skuInput} trong kho.`,
      );
    }

    const idempotencyKey = createHash('sha256')
      .update(
        [
          caller.userId,
          conversationId,
          'restock',
          item.sku,
          String(quantity),
          reason ?? '',
        ].join('|'),
      )
      .digest('hex');
    const expiresAt = new Date(Date.now() + DRAFT_TTL_MS).toISOString();
    const payload: RestockPayload = {
      sku: item.sku,
      name: item.name,
      unit: item.unit,
      quantity,
      reason,
      currentStock: item.stock,
    };
    const id = randomUUID();
    const inserted = await this.db.query(
      `INSERT INTO assistant_write_drafts
         (id, created_by, type, status, version, idempotency_key, payload, expires_at)
       VALUES ($1, $2, 'restock', 'draft', 1, $3, $4::jsonb, $5)
       ON CONFLICT (tenant_id, idempotency_key) DO NOTHING
       RETURNING *`,
      [id, caller.userId, idempotencyKey, JSON.stringify(payload), expiresAt],
    );
    let row = inserted.rows[0] as DraftRow | undefined;
    if (!row) {
      const existing = await this.db.query(
        `SELECT * FROM assistant_write_drafts
         WHERE idempotency_key = $1 AND created_by = $2`,
        [idempotencyKey, caller.userId],
      );
      row = existing.rows[0] as DraftRow | undefined;
    }
    if (!row) {
      throw new ConflictException(
        'Không tạo được draft nhập kho; thử lại.',
      );
    }
    const draft = mapDraft(row);
    if (inserted.rows.length > 0) {
      await this.auditSafe({
        caller,
        action: 'assistant.restock.proposed',
        detail: `Draft ${draft.id}: SKU ${draft.sku} +${draft.quantity} ${draft.unit}; tồn ${draft.currentStock}` +
          (draft.reason ? `; lý do: ${draft.reason}` : ''),
      });
    }
    return draft;
  }

  async getMany(
    caller: Caller,
    draftIds: string[],
  ): Promise<Map<string, AssistantRestockDraft>> {
    const ids = [...new Set(draftIds)].slice(0, 50);
    if (ids.length === 0) {
      return new Map();
    }
    const found = await this.db.query(
      `SELECT * FROM assistant_write_drafts
       WHERE id = ANY($1::text[]) AND created_by = $2`,
      [ids, caller.userId],
    );
    const result = new Map<string, AssistantRestockDraft>();
    for (const row of found.rows as DraftRow[]) {
      result.set(String(row.id), mapDraft(row));
    }
    return result;
  }

  async get(caller: Caller, draftId: string): Promise<AssistantRestockDraft> {
    const found = await this.db.query(
      `SELECT * FROM assistant_write_drafts
       WHERE id = $1 AND created_by = $2`,
      [draftId, caller.userId],
    );
    const row = found.rows[0] as DraftRow | undefined;
    if (!row) {
      throw new NotFoundException('Không tìm thấy draft.');
    }
    return mapDraft(row);
  }

  async confirm(
    caller: Caller,
    draftId: string,
    version: unknown,
  ): Promise<AssistantRestockDraft> {
    if (!hasAnyRole(caller.roles, INVENTORY_WRITE_ROLES)) {
      throw new ForbiddenException(
        'Cần quyền nhập kho để xác nhận đề xuất.',
      );
    }
    if (
      typeof version !== 'number' ||
      !Number.isInteger(version) ||
      version <= 0
    ) {
      throw new BadRequestException('version không hợp lệ.');
    }

    const outcome = await this.db.withTransaction(async (client) => {
      const found = await client.query(
        `SELECT * FROM assistant_write_drafts
         WHERE id = $1 AND created_by = $2
         FOR UPDATE`,
        [draftId, caller.userId],
      );
      const row = found.rows[0] as DraftRow | undefined;
      if (!row) {
        throw new NotFoundException('Không tìm thấy draft.');
      }
      const current = mapDraft(row);
      if (current.status === 'applied') {
        return { draft: current, restock: null, already: true };
      }
      if (current.status === 'expired') {
        throw new ConflictException('Draft đã hết hạn.');
      }
      if (!canTransition(current.status, 'confirm')) {
        throw new ConflictException(
          `Draft đang ở trạng thái ${current.status}, không thể xác nhận.`,
        );
      }
      if (current.version !== version) {
        throw new ConflictException(
          'Draft đã thay đổi; tải lại trước khi xác nhận.',
        );
      }
      const restock = await this.inventory.restockWithClient(
        current.sku,
        {
          quantity: current.quantity,
          reason: current.reason ?? undefined,
        },
        client,
      );
      const updated = await client.query(
        `UPDATE assistant_write_drafts
         SET status = 'applied',
             version = version + 1,
             result = $3::jsonb,
             confirmed_by = $4,
             confirmed_at = now(),
             applied_at = now(),
             updated_at = now()
         WHERE id = $1 AND created_by = $2
           AND status = 'draft' AND version = $5
         RETURNING *`,
        [
          draftId,
          caller.userId,
          JSON.stringify({
            stockBefore: restock.before,
            stockAfter: restock.after,
          }),
          caller.userId,
          version,
        ],
      );
      const updatedRow = updated.rows[0] as DraftRow | undefined;
      if (!updatedRow) {
        throw new ConflictException(
          'Draft đã thay đổi; tải lại trước khi xác nhận.',
        );
      }
      return {
        draft: mapDraft(updatedRow),
        restock,
        already: false,
      };
    });

    if (!outcome.already && outcome.restock) {
      await this.auditSafe({
        caller,
        action: 'inventory.restocked',
        detail:
          `Nhập thêm ${outcome.draft.quantity} ${outcome.draft.unit} cho SKU ${outcome.draft.sku}` +
          (outcome.draft.reason ? ` (lý do: ${outcome.draft.reason})` : '') +
          `. Tồn kho: ${outcome.restock.before} -> ${outcome.restock.after} ${outcome.draft.unit}.`,
      });
      await this.auditSafe({
        caller,
        action: 'assistant.restock.confirmed',
        detail:
          `Draft ${outcome.draft.id}: SKU ${outcome.draft.sku} +${outcome.draft.quantity} ${outcome.draft.unit}; tồn ${outcome.restock.before} -> ${outcome.restock.after}.`,
      });
    }
    return outcome.draft;
  }

  async cancel(
    caller: Caller,
    draftId: string,
    version: unknown,
  ): Promise<AssistantRestockDraft> {
    if (
      typeof version !== 'number' ||
      !Number.isInteger(version) ||
      version <= 0
    ) {
      throw new BadRequestException('version không hợp lệ.');
    }
    const outcome = await this.db.withTransaction(async (client) => {
      const found = await client.query(
        `SELECT * FROM assistant_write_drafts
         WHERE id = $1 AND created_by = $2
         FOR UPDATE`,
        [draftId, caller.userId],
      );
      const row = found.rows[0] as DraftRow | undefined;
      if (!row) {
        throw new NotFoundException('Không tìm thấy draft.');
      }
      const current = mapDraft(row);
      if (current.status === 'cancelled') {
        return { draft: current, cancelled: false };
      }
      if (current.status === 'expired') {
        throw new ConflictException('Draft đã hết hạn.');
      }
      if (!canTransition(current.status, 'cancel')) {
        throw new ConflictException(
          `Draft đang ở trạng thái ${current.status}, không thể huỷ.`,
        );
      }
      if (current.version !== version) {
        throw new ConflictException(
          'Draft đã thay đổi; tải lại trước khi huỷ.',
        );
      }
      const updated = await client.query(
        `UPDATE assistant_write_drafts
         SET status = 'cancelled',
             version = version + 1,
             cancelled_by = $3,
             cancelled_at = now(),
             updated_at = now()
         WHERE id = $1 AND created_by = $2
           AND status = 'draft' AND version = $4
         RETURNING *`,
        [draftId, caller.userId, caller.userId, version],
      );
      const updatedRow = updated.rows[0] as DraftRow | undefined;
      if (!updatedRow) {
        throw new ConflictException(
          'Draft đã thay đổi; tải lại trước khi huỷ.',
        );
      }
      return { draft: mapDraft(updatedRow), cancelled: true };
    });
    if (outcome.cancelled) {
      await this.auditSafe({
        caller,
        action: 'assistant.restock.cancelled',
        detail: `Draft ${outcome.draft.id}: SKU ${outcome.draft.sku} +${outcome.draft.quantity} ${outcome.draft.unit}.`,
      });
    }
    return outcome.draft;
  }

  private async auditSafe(input: {
    caller: Caller;
    action: string;
    detail: string;
  }): Promise<void> {
    try {
      await this.audit.append({
        actor: input.caller.username,
        role: input.caller.roles[0] ?? '',
        action: input.action,
        orderId: '',
        from: null,
        to: null,
        detail: input.detail,
      });
    } catch (error) {
      this.logger.warn(
        `Không ghi audit ${input.action}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
