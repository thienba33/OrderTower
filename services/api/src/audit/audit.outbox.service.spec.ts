// SPDX-License-Identifier: Apache-2.0
import type { Queryable } from '../db/db.types';
import type { DbService } from '../db/db.service';
import type { TenantContextService } from '../tenant/tenant-context.service';
import type { AuditStore } from './audit.store';
import { OutboxAuditService } from './audit.outbox.service';

function makeFakeDb() {
  const inserts: unknown[][] = [];
  const db: Queryable = {
    query: async (text: string, params?: unknown[]) => {
      inserts.push([text, params]);
      return { rows: [], rowCount: 1 };
    },
  };
  return { db: db as unknown as DbService, inserts };
}

const store = {
  append: async () => {
    throw new Error('không được gọi store.append');
  },
  getAll: async () => [],
} as unknown as AuditStore;

describe('OutboxAuditService', () => {
  it('ghi audit.record vào outbox trong transaction hiện tại', async () => {
    const { db, inserts } = makeFakeDb();
    const service = new OutboxAuditService(
      store,
      db,
      { getTenantId: () => 'tenant-a' } as unknown as TenantContextService,
    );
    const client: Queryable = db;
    const record = await service.append(
      {
        actor: 'seed',
        role: 'Quản trị viên',
        action: 'order.created',
        orderId: 'DH-4001',
        from: null,
        to: 'Mới tạo',
        detail: 'demo',
        at: '2026-12-02T01:02:03.000Z',
      },
      client,
    );
    expect(record.orderId).toBe('DH-4001');
    expect(record.seq).toBe(0);
    expect(inserts).toHaveLength(1);
    expect(String(inserts[0][0])).toContain('INSERT INTO audit_outbox');
    expect(inserts[0][1]).toEqual([expect.any(String)]);
    const payload = JSON.parse(String((inserts[0][1] as unknown[])[0])) as Record<
      string,
      unknown
    >;
    expect(payload).toMatchObject({
      actor: 'seed',
      action: 'order.created',
      orderId: 'DH-4001',
      at: '2026-12-02T01:02:03.000Z',
      tenantId: 'tenant-a',
    });
  });

  it('không có client thì dùng DbService', async () => {
    const { db, inserts } = makeFakeDb();
    const service = new OutboxAuditService(store, db);
    await service.append({
      actor: 'seed',
      role: 'Quản trị viên',
      action: 'order.updated',
      orderId: 'DH-4002',
    });
    expect(inserts).toHaveLength(1);
  });

  it('getAll/verify đi qua CoreClient khi có core', async () => {
    const { db } = makeFakeDb();
    const core = {
      listAudit: jest.fn(async () => [{ seq: 1 }]),
      verifyAudit: jest.fn(async () => ({
        valid: true,
        checked: 1,
        brokenAt: null,
      })),
    };
    const service = new OutboxAuditService(
      store,
      db,
      undefined,
      core as unknown as import('../core-client/core-client.service').CoreClientService,
    );
    expect(await service.getAll()).toEqual([{ seq: 1 }]);
    expect(await service.verify()).toEqual({
      valid: true,
      checked: 1,
      brokenAt: null,
    });
  });
});
