// SPDX-License-Identifier: Apache-2.0
import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { Caller } from '../auth/auth.types';
import type { AuditService } from '../audit/audit.service';
import type { DbService } from '../db/db.service';
import type { InventoryService } from '../inventory/inventory.service';
import { AssistantWriteService } from './assistant-write.service';

const warehouse: Caller = {
  userId: 'demo.warehouse-staff',
  username: 'demo.warehouse-staff',
  roles: ['Nhân viên kho'],
};
const dispatcher: Caller = {
  userId: 'demo.dispatcher',
  username: 'demo.dispatcher',
  roles: ['Điều phối viên'],
};

const item = {
  sku: 'CK-03',
  name: 'Cá khô 300g',
  unit: 'gói',
  unitPrice: 50000,
  stock: 324,
  reserved: 7,
};

function draftRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'draft-1',
    created_by: warehouse.userId,
    type: 'restock',
    status: 'draft',
    version: 1,
    idempotency_key: 'key',
    payload: {
      sku: 'CK-03',
      name: 'Cá khô 300g',
      unit: 'gói',
      quantity: 10,
      reason: 'test',
      currentStock: 324,
    },
    result: null,
    expires_at: '2026-12-01T00:00:00.000Z',
    confirmed_by: null,
    confirmed_at: null,
    cancelled_by: null,
    cancelled_at: null,
    applied_at: null,
    created_at: '2026-11-30T00:00:00.000Z',
    updated_at: '2026-11-30T00:00:00.000Z',
    ...overrides,
  };
}

function makeService(options: {
  insertRow?: Record<string, unknown> | null;
  selectRow?: Record<string, unknown> | null;
  transactionRow?: Record<string, unknown> | null;
}) {
  const db = {
    query: jest.fn(async (sql: string) => {
      if (sql.includes('INSERT INTO assistant_write_drafts')) {
        return { rows: options.insertRow ? [options.insertRow] : [] };
      }
      return { rows: options.selectRow ? [options.selectRow] : [] };
    }),
    withTransaction: jest.fn(async (fn: (client: { query: jest.Mock }) => unknown) => {
      const client = {
        query: jest.fn(async (sql: string) => {
          if (sql.includes('UPDATE assistant_write_drafts')) {
            return {
              rows: options.transactionRow
                ? [
                    {
                      ...options.transactionRow,
                      status: 'applied',
                      version: 2,
                      result: { stockBefore: 324, stockAfter: 334 },
                      confirmed_at: '2026-11-30T00:01:00.000Z',
                    },
                  ]
                : [],
            };
          }
          return {
            rows: options.transactionRow ? [options.transactionRow] : [],
          };
        }),
      };
      return fn(client);
    }),
  } as unknown as DbService;
  const inventory = {
    get: jest.fn(async () => item),
    restockWithClient: jest.fn(async () => ({
      before: 324,
      after: 334,
      item: { ...item, stock: 334 },
    })),
  } as unknown as InventoryService;
  const audit = { append: jest.fn(async () => ({})) } as unknown as AuditService;
  return {
    service: new AssistantWriteService(db, inventory, audit),
    db,
    inventory,
    audit,
  };
}

describe('AssistantWriteService', () => {
  it('tạo draft, không đổi tồn, có audit', async () => {
    const { service, inventory, audit } = makeService({
      insertRow: draftRow(),
    });

    const draft = await service.proposeRestock(warehouse, 'conv-1', {
      sku: 'CK-03',
      quantity: 10,
      reason: 'test',
    });

    expect(draft.status).toBe('draft');
    expect(draft.sku).toBe('CK-03');
    expect(draft.quantity).toBe(10);
    expect(inventory.get).toHaveBeenCalled();
    expect(inventory.restockWithClient).not.toHaveBeenCalled();
    expect(audit.append).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'assistant.restock.proposed' }),
    );
  });

  it('chặn tạo draft nếu không có quyền nhập kho', async () => {
    const { service } = makeService({ insertRow: draftRow() });

    await expect(
      service.proposeRestock(dispatcher, 'conv-1', {
        sku: 'CK-03',
        quantity: 10,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('chặn confirm nếu không có quyền nhập kho', async () => {
    const { service } = makeService({ transactionRow: draftRow() });

    await expect(
      service.confirm(dispatcher, 'draft-1', 1),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('confirm draft áp dụng đúng một lần', async () => {
    const { service, inventory, audit } = makeService({
      transactionRow: draftRow(),
    });

    const draft = await service.confirm(warehouse, 'draft-1', 1);

    expect(draft.status).toBe('applied');
    expect(draft.stockAfter).toBe(334);
    expect(inventory.restockWithClient).toHaveBeenCalledTimes(1);
    expect(audit.append).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'assistant.restock.confirmed' }),
    );
  });

  it('confirm sai version bị chặn', async () => {
    const { service, inventory } = makeService({
      transactionRow: draftRow(),
    });

    await expect(
      service.confirm(warehouse, 'draft-1', 99),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(inventory.restockWithClient).not.toHaveBeenCalled();
  });

  it('confirm draft đã applied là idempotent', async () => {
    const { service, inventory, audit } = makeService({
      transactionRow: draftRow({
        status: 'applied',
        version: 2,
        result: { stockBefore: 324, stockAfter: 334 },
        confirmed_at: '2026-11-30T00:01:00.000Z',
      }),
    });

    const draft = await service.confirm(warehouse, 'draft-1', 1);

    expect(draft.status).toBe('applied');
    expect(draft.stockAfter).toBe(334);
    expect(inventory.restockWithClient).not.toHaveBeenCalled();
    expect(audit.append).not.toHaveBeenCalled();
  });
});
