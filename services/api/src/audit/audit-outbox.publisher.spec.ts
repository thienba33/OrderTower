// SPDX-License-Identifier: Apache-2.0
import type { CoreClientService } from '../core-client/core-client.service';
import type { DbService } from '../db/db.service';
import { AuditOutboxPublisher } from './audit-outbox.publisher';

function makeDb(options?: { failStatus?: string }) {
  const queries: Array<{ text: string; params?: unknown[] }> = [];
  const db = {
    query: jest.fn(async (text: string, params?: unknown[]) => {
      queries.push({ text, params });
      if (text.includes('SELECT id, payload')) {
        return {
          rows: [
            {
              id: '7',
              payload: {
                actor: 'seed',
                role: 'Quản trị viên',
                action: 'order.created',
                orderId: 'DH-5001',
              },
              attempts: 0,
              max_attempts: 5,
            },
          ],
          rowCount: 1,
        };
      }
      if (text.includes("SET status = 'processed'")) {
        return { rows: [], rowCount: 1 };
      }
      return {
        rows: [{ status: options?.failStatus ?? 'pending' }],
        rowCount: 1,
      };
    }),
  } as unknown as DbService;
  return { db, queries };
}

describe('AuditOutboxPublisher', () => {
  it('publish audit outbox với sourceEventId âm và mark processed', async () => {
    const { db, queries } = makeDb();
    const ingestAudit = jest.fn(async () => undefined);
    const publisher = new AuditOutboxPublisher(
      db,
      { ingestAudit } as unknown as CoreClientService,
    );
    const result = await publisher.publishPending();
    expect(result).toEqual({ published: 1, retried: 0, failed: 0 });
    expect(ingestAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'DH-5001',
        sourceEventId: -7,
      }),
    );
    expect(queries.some((item) => item.text.includes('UPDATE audit_outbox'))).toBe(
      true,
    );
  });

  it('lỗi core thì retry hoặc dead-letter theo max_attempts', async () => {
    const { db } = makeDb({ failStatus: 'pending' });
    const publisher = new AuditOutboxPublisher(
      db,
      {
        ingestAudit: jest.fn(async () => {
          throw new Error('core down');
        }),
      } as unknown as CoreClientService,
    );
    expect(await publisher.publishPending()).toEqual({
      published: 0,
      retried: 1,
      failed: 0,
    });

    const failedDb = makeDb({ failStatus: 'failed' }).db;
    const failedPublisher = new AuditOutboxPublisher(
      failedDb,
      {
        ingestAudit: jest.fn(async () => {
          throw new Error('core down');
        }),
      } as unknown as CoreClientService,
    );
    expect(await failedPublisher.publishPending()).toEqual({
      published: 0,
      retried: 0,
      failed: 1,
    });
  });
});
