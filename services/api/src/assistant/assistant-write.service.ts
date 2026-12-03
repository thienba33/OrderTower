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
  ORDER_CANCEL_ROLES,
  hasAnyRole,
} from '../auth/permissions';
import { DbService } from '../db/db.service';
import { InventoryService } from '../inventory/inventory.service';
import { OrdersService } from '../orders/orders.service';
import type { Order } from '../orders/orders.types';
import { redactPii } from './assistant-redaction';
import { detectPromptInjection } from './assistant-guard';
import {
  canTransition,
  isDraftExpired,
} from './assistant-write-state';
import type {
  AssistantDraftStatus,
  AssistantOrderCancelDraft,
  AssistantRestockDraft,
  AssistantWriteDraft,
} from './assistant.types';

const DRAFT_TTL_MS = 15 * 60_000;
const MAX_QUANTITY = 100_000;
const MAX_REASON_LENGTH = 200;
const MIN_CANCEL_REASON_LENGTH = 5;
const MAX_ORDER_ID_LENGTH = 64;

// Đồng bộ với order-flow v1/v2: chỉ hai trạng thái đầu có chuyển -> Hủy.
const ORDER_CANCEL_FROM_STATES: readonly string[] = [
  'Mới tạo',
  'Đã kiểm tra',
];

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

interface OrderCancelPayload {
  orderId: string;
  fromState: string;
  reason: string;
}

interface OrderCancelResult {
  orderId: string;
  fromState: string;
  toState: string;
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

function draftStatus(row: DraftRow, now: number): AssistantDraftStatus {
  const stored = String(row.status);
  const expiresAt = toIso(row.expires_at);
  return stored === 'draft' && isDraftExpired(expiresAt, now)
    ? 'expired'
    : (stored as AssistantDraftStatus);
}

function mapRestockDraft(
  row: DraftRow,
  now = Date.now(),
): AssistantRestockDraft {
  const payload = parseObject(row.payload);
  const result = parseObject(row.result);
  const stockAfter =
    typeof result.stockAfter === 'number' ? result.stockAfter : null;
  return {
    id: String(row.id),
    type: 'restock',
    status: draftStatus(row, now),
    version: Number(row.version),
    sku: String(payload.sku ?? ''),
    name: String(payload.name ?? ''),
    unit: String(payload.unit ?? ''),
    quantity: Number(payload.quantity ?? 0),
    reason:
      typeof payload.reason === 'string' ? payload.reason : null,
    currentStock: Number(payload.currentStock ?? 0),
    expiresAt: toIso(row.expires_at),
    createdAt: toIso(row.created_at),
    confirmedAt: row.confirmed_at ? toIso(row.confirmed_at) : null,
    stockAfter,
  };
}

function mapOrderCancelDraft(
  row: DraftRow,
  now = Date.now(),
): AssistantOrderCancelDraft {
  const payload = parseObject(row.payload);
  const result = parseObject(row.result);
  return {
    id: String(row.id),
    type: 'order-cancel',
    status: draftStatus(row, now),
    version: Number(row.version),
    orderId: String(payload.orderId ?? ''),
    fromState: String(payload.fromState ?? ''),
    reason: typeof payload.reason === 'string' ? payload.reason : '',
    expiresAt: toIso(row.expires_at),
    createdAt: toIso(row.created_at),
    confirmedAt: row.confirmed_at ? toIso(row.confirmed_at) : null,
    toState: typeof result.toState === 'string' ? result.toState : null,
  };
}

function mapDraft(
  row: DraftRow,
  now = Date.now(),
): AssistantWriteDraft | null {
  const type = String(row.type);
  if (type === 'restock') {
    return mapRestockDraft(row, now);
  }
  if (type === 'order-cancel') {
    return mapOrderCancelDraft(row, now);
  }
  return null;
}

@Injectable()
export class AssistantWriteService {
  private readonly logger = new Logger(AssistantWriteService.name);

  constructor(
    private readonly db: DbService,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
    private readonly orders: OrdersService,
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
    if (reason && detectPromptInjection(reason)) {
      throw new BadRequestException(
        'reason chứa nội dung không hợp lệ.',
      );
    }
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
    const draft = mapRestockDraft(row);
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

  async proposeOrderCancel(
    caller: Caller,
    conversationId: string,
    input: { orderId?: unknown; reason?: unknown },
  ): Promise<AssistantOrderCancelDraft> {
    if (!hasAnyRole(caller.roles, ORDER_CANCEL_ROLES)) {
      throw new ForbiddenException(
        'Cần quyền điều phối để tạo đề xuất huỷ đơn.',
      );
    }
    const orderId =
      typeof input.orderId === 'string' ? input.orderId.trim() : '';
    if (
      orderId === '' ||
      orderId.length > MAX_ORDER_ID_LENGTH
    ) {
      throw new BadRequestException('orderId không hợp lệ.');
    }
    const rawReason =
      typeof input.reason === 'string' ? input.reason.trim() : '';
    if (
      rawReason.length < MIN_CANCEL_REASON_LENGTH ||
      rawReason.length > MAX_REASON_LENGTH
    ) {
      throw new BadRequestException(
        `reason phải từ ${MIN_CANCEL_REASON_LENGTH} đến ${MAX_REASON_LENGTH} ký tự.`,
      );
    }
    const reason = redactPii(rawReason);
    if (detectPromptInjection(reason)) {
      throw new BadRequestException(
        'reason chứa nội dung không hợp lệ.',
      );
    }
    const order = await this.orders.findOne(orderId);
    if (!ORDER_CANCEL_FROM_STATES.includes(order.state)) {
      throw new ConflictException(
        `Đơn ${orderId} đang ở trạng thái "${order.state}"; chỉ đề xuất huỷ được từ "Mới tạo" hoặc "Đã kiểm tra".`,
      );
    }

    const idempotencyKey = createHash('sha256')
      .update(
        [
          caller.userId,
          conversationId,
          'order-cancel',
          orderId,
          reason,
        ].join('|'),
      )
      .digest('hex');
    const expiresAt = new Date(Date.now() + DRAFT_TTL_MS).toISOString();
    const payload: OrderCancelPayload = {
      orderId,
      fromState: order.state,
      reason,
    };
    const id = randomUUID();
    const inserted = await this.db.query(
      `INSERT INTO assistant_write_drafts
         (id, created_by, type, status, version, idempotency_key, payload, expires_at)
       VALUES ($1, $2, 'order-cancel', 'draft', 1, $3, $4::jsonb, $5)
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
        'Không tạo được draft huỷ đơn; thử lại.',
      );
    }
    const draft = mapOrderCancelDraft(row);
    if (inserted.rows.length > 0) {
      await this.auditSafe({
        caller,
        action: 'assistant.order_cancel.proposed',
        orderId: draft.orderId,
        from: draft.fromState,
        to: 'Hủy',
        detail: `Draft ${draft.id}: huỷ đơn ${draft.orderId} (${draft.fromState}); lý do: ${draft.reason}`,
      });
    }
    return draft;
  }

  async getMany(
    caller: Caller,
    draftIds: string[],
  ): Promise<Map<string, AssistantWriteDraft>> {
    const ids = [...new Set(draftIds)].slice(0, 50);
    if (ids.length === 0) {
      return new Map();
    }
    const found = await this.db.query(
      `SELECT * FROM assistant_write_drafts
       WHERE id = ANY($1::text[]) AND created_by = $2`,
      [ids, caller.userId],
    );
    const result = new Map<string, AssistantWriteDraft>();
    for (const row of found.rows as DraftRow[]) {
      const draft = mapDraft(row);
      if (draft) {
        result.set(String(row.id), draft);
      }
    }
    return result;
  }

  async get(
    caller: Caller,
    draftId: string,
  ): Promise<AssistantWriteDraft> {
    const found = await this.db.query(
      `SELECT * FROM assistant_write_drafts
       WHERE id = $1 AND created_by = $2`,
      [draftId, caller.userId],
    );
    const row = found.rows[0] as DraftRow | undefined;
    if (!row) {
      throw new NotFoundException('Không tìm thấy draft.');
    }
    const draft = mapDraft(row);
    if (!draft) {
      throw new NotFoundException('Loại draft không được hỗ trợ.');
    }
    return draft;
  }

  async confirm(
    caller: Caller,
    draftId: string,
    version: unknown,
  ): Promise<AssistantWriteDraft> {
    const current = await this.get(caller, draftId);
    if (current.type === 'restock') {
      return this.confirmRestock(caller, current, version);
    }
    return this.confirmOrderCancel(caller, current, version);
  }

  private async confirmRestock(
    caller: Caller,
    draft: AssistantRestockDraft,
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
        [draft.id, caller.userId],
      );
      const row = found.rows[0] as DraftRow | undefined;
      if (!row) {
        throw new NotFoundException('Không tìm thấy draft.');
      }
      const current = mapRestockDraft(row);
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
          draft.id,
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
        draft: mapRestockDraft(updatedRow),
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

  private async confirmOrderCancel(
    caller: Caller,
    draft: AssistantOrderCancelDraft,
    version: unknown,
  ): Promise<AssistantOrderCancelDraft> {
    if (!hasAnyRole(caller.roles, ORDER_CANCEL_ROLES)) {
      throw new ForbiddenException(
        'Cần quyền điều phối để xác nhận huỷ đơn.',
      );
    }
    if (
      typeof version !== 'number' ||
      !Number.isInteger(version) ||
      version <= 0
    ) {
      throw new BadRequestException('version không hợp lệ.');
    }
    if (draft.status === 'applied') {
      return draft;
    }
    if (draft.status === 'expired') {
      throw new ConflictException('Draft đã hết hạn.');
    }
    if (!canTransition(draft.status, 'confirm')) {
      throw new ConflictException(
        `Draft đang ở trạng thái ${draft.status}, không thể xác nhận.`,
      );
    }
    if (draft.version !== version) {
      throw new ConflictException(
        'Draft đã thay đổi; tải lại trước khi xác nhận.',
      );
    }

    const sourceRef = `assistant-draft:${draft.id}`;
    let order: Order;
    try {
      order = await this.orders.transition(
        draft.orderId,
        {
          to: 'Hủy',
          reason: draft.reason,
          sourceRef,
        },
        caller,
      );
    } catch (error) {
      if (!(error instanceof ConflictException)) {
        throw error;
      }
      // Có thể đơn đã được huỷ bởi chính draft này ở lần trước (crash giữa
      // bước transition và bước cập nhật draft). Chỉ nuốt lỗi khi lịch sử
      // đơn có đúng sourceRef + trạng thái Hủy.
      const existing = await this.findOrderSafe(draft.orderId);
      const appliedByThisDraft =
        existing?.state === 'Hủy' &&
        existing.history.some(
          (entry) =>
            entry.to === 'Hủy' && entry.sourceRef === sourceRef,
        );
      if (!appliedByThisDraft || !existing) {
        throw error;
      }
      order = existing;
    }

    const updated = await this.db.query(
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
        draft.id,
        caller.userId,
        JSON.stringify({
          orderId: draft.orderId,
          fromState: draft.fromState,
          toState: order.state,
        } satisfies OrderCancelResult),
        caller.userId,
        version,
      ],
    );
    const updatedRow = updated.rows[0] as DraftRow | undefined;
    if (!updatedRow) {
      const latest = await this.get(caller, draft.id);
      if (latest.status === 'applied') {
        return latest as AssistantOrderCancelDraft;
      }
      throw new ConflictException(
        'Draft đã thay đổi; tải lại trước khi xác nhận.',
      );
    }

    const applied = mapOrderCancelDraft(updatedRow);
    await this.auditSafe({
      caller,
      action: 'assistant.order_cancel.confirmed',
      orderId: applied.orderId,
      from: applied.fromState,
      to: order.state,
      detail: `Draft ${applied.id}: huỷ đơn ${applied.orderId} (${applied.fromState}) -> ${order.state}; lý do: ${applied.reason}`,
    });
    return applied;
  }

  async cancel(
    caller: Caller,
    draftId: string,
    version: unknown,
  ): Promise<AssistantWriteDraft> {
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
      if (!current) {
        throw new NotFoundException('Loại draft không được hỗ trợ.');
      }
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
      const updatedDraft = updatedRow ? mapDraft(updatedRow) : null;
      if (!updatedDraft) {
        throw new ConflictException(
          'Draft đã thay đổi; tải lại trước khi huỷ.',
        );
      }
      return { draft: updatedDraft, cancelled: true };
    });
    if (outcome.cancelled) {
      const draft = outcome.draft;
      await this.auditSafe({
        caller,
        action:
          draft.type === 'restock'
            ? 'assistant.restock.cancelled'
            : 'assistant.order_cancel.cancelled',
        ...(draft.type === 'order-cancel'
          ? {
              orderId: draft.orderId,
              from: draft.fromState,
              to: 'Hủy',
            }
          : {}),
        detail:
          draft.type === 'restock'
            ? `Draft ${draft.id}: SKU ${draft.sku} +${draft.quantity} ${draft.unit}.`
            : `Draft ${draft.id}: huỷ đề xuất huỷ đơn ${draft.orderId} (${draft.fromState}).`,
      });
    }
    return outcome.draft;
  }

  private async findOrderSafe(orderId: string): Promise<Order | null> {
    try {
      return await this.orders.findOne(orderId);
    } catch {
      return null;
    }
  }

  private async auditSafe(input: {
    caller: Caller;
    action: string;
    detail: string;
    orderId?: string;
    from?: string | null;
    to?: string | null;
  }): Promise<void> {
    try {
      await this.audit.append({
        actor: input.caller.username,
        role: input.caller.roles[0] ?? '',
        action: input.action,
        orderId: input.orderId ?? '',
        from: input.from ?? null,
        to: input.to ?? null,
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
