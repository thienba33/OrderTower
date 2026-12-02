// SPDX-License-Identifier: Apache-2.0
import { DbService } from '../db/db.service';
import type {
  DispatchWave,
  DispatchWaveRequest,
  DispatchWaveRequestStore,
  DispatchWaveStore,
} from './dispatch-wave.types';

export const DISPATCH_WAVE_STORE = Symbol('DISPATCH_WAVE_STORE');
export const DISPATCH_WAVE_REQUEST_STORE = Symbol(
  'DISPATCH_WAVE_REQUEST_STORE',
);

function copyWave(wave: DispatchWave): DispatchWave {
  return JSON.parse(JSON.stringify(wave)) as DispatchWave;
}

function copyRequest(request: DispatchWaveRequest): DispatchWaveRequest {
  return JSON.parse(JSON.stringify(request)) as DispatchWaveRequest;
}

// Kho đợt giao trong bộ nhớ, dùng cho test đơn vị.
export class InMemoryDispatchWaveStore implements DispatchWaveStore {
  private waves = new Map<string, DispatchWave>();

  async save(wave: DispatchWave): Promise<void> {
    this.waves.set(wave.id, copyWave(wave));
  }

  async findById(id: string): Promise<DispatchWave | null> {
    const found = this.waves.get(id);
    return found ? copyWave(found) : null;
  }

  async list(): Promise<DispatchWave[]> {
    return [...this.waves.values()]
      .sort((a, b) =>
        a.createdAt === b.createdAt
          ? a.id.localeCompare(b.id)
          : a.createdAt.localeCompare(b.createdAt),
      )
      .map(copyWave);
  }
}

// Kho đợt giao Postgres, lưu bền. Mục đợt nằm ở bảng
// dispatch_wave_items riêng, mỗi lần save ghi lại toàn bộ mục của đợt.
export class PostgresDispatchWaveStore implements DispatchWaveStore {
  constructor(private readonly db: DbService) {}

  private async toWave(
    row: Record<string, unknown>,
  ): Promise<DispatchWave> {
    const items = await this.db.query(
      `SELECT order_id, position, shipment_id FROM dispatch_wave_items
        WHERE wave_id = $1 ORDER BY position ASC, order_id ASC`,
      [row.id],
    );
    return {
      id: row.id as string,
      driverId: row.driver_id as string,
      vehicleId: row.vehicle_id as string,
      status: row.status as DispatchWave['status'],
      items: (items.rows as Array<Record<string, unknown>>).map((item) => ({
        orderId: item.order_id as string,
        position: item.position as number,
        shipmentId: item.shipment_id as string,
      })),
      createdBy: row.created_by as string,
      createdAt: (row.created_at as Date).toISOString(),
      updatedAt: (row.updated_at as Date).toISOString(),
      completedAt:
        row.completed_at === null
          ? null
          : (row.completed_at as Date).toISOString(),
    };
  }

  async save(wave: DispatchWave): Promise<void> {
    await this.db.withTransaction(async (client) => {
      await client.query(
        `INSERT INTO dispatch_waves
           (id, tenant_id, driver_id, vehicle_id, status, created_by,
            created_at, updated_at, completed_at)
         VALUES ($1, 'default', $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO UPDATE SET
           driver_id = EXCLUDED.driver_id,
           vehicle_id = EXCLUDED.vehicle_id,
           status = EXCLUDED.status,
           created_by = EXCLUDED.created_by,
           updated_at = EXCLUDED.updated_at,
           completed_at = EXCLUDED.completed_at`,
        [
          wave.id,
          wave.driverId,
          wave.vehicleId,
          wave.status,
          wave.createdBy,
          wave.createdAt,
          wave.updatedAt,
          wave.completedAt,
        ],
      );
      await client.query(
        'DELETE FROM dispatch_wave_items WHERE wave_id = $1',
        [wave.id],
      );
      for (const item of wave.items) {
        await client.query(
          `INSERT INTO dispatch_wave_items
             (wave_id, order_id, position, shipment_id)
           VALUES ($1, $2, $3, $4)`,
          [wave.id, item.orderId, item.position, item.shipmentId],
        );
      }
    });
  }

  async findById(id: string): Promise<DispatchWave | null> {
    const found = await this.db.query(
      'SELECT * FROM dispatch_waves WHERE id = $1',
      [id],
    );
    const rows = found.rows as Array<Record<string, unknown>>;
    return rows.length > 0 ? this.toWave(rows[0]) : null;
  }

  async list(): Promise<DispatchWave[]> {
    const found = await this.db.query(
      'SELECT * FROM dispatch_waves ORDER BY created_at ASC, id ASC',
    );
    const waves: DispatchWave[] = [];
    for (const row of found.rows as Array<Record<string, unknown>>) {
      waves.push(await this.toWave(row));
    }
    return waves;
  }
}

// Kho yêu cầu nhận đợt mới trong bộ nhớ, dùng cho test đơn vị.
export class InMemoryDispatchWaveRequestStore
  implements DispatchWaveRequestStore
{
  private requests = new Map<string, DispatchWaveRequest>();

  async save(request: DispatchWaveRequest): Promise<void> {
    this.requests.set(request.id, copyRequest(request));
  }

  async findPendingByUsername(
    username: string,
  ): Promise<DispatchWaveRequest | null> {
    const found = [...this.requests.values()]
      .filter(
        (item) => item.username === username && item.status === 'Chờ xử lý',
      )
      .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
    return found.length > 0 ? copyRequest(found[0]) : null;
  }

  async listPending(): Promise<DispatchWaveRequest[]> {
    return [...this.requests.values()]
      .filter((item) => item.status === 'Chờ xử lý')
      .sort((a, b) =>
        a.requestedAt === b.requestedAt
          ? a.id.localeCompare(b.id)
          : a.requestedAt.localeCompare(b.requestedAt),
      )
      .map(copyRequest);
  }

  async list(): Promise<DispatchWaveRequest[]> {
    return [...this.requests.values()]
      .sort((a, b) =>
        a.requestedAt === b.requestedAt
          ? a.id.localeCompare(b.id)
          : a.requestedAt.localeCompare(b.requestedAt),
      )
      .map(copyRequest);
  }
}

// Kho yêu cầu nhận đợt mới Postgres, lưu bền.
export class PostgresDispatchWaveRequestStore
  implements DispatchWaveRequestStore
{
  constructor(private readonly db: DbService) {}

  private toRequest(row: Record<string, unknown>): DispatchWaveRequest {
    return {
      id: row.id as string,
      username: row.username as string,
      status: row.status as DispatchWaveRequest['status'],
      requestedAt: (row.requested_at as Date).toISOString(),
      resolvedAt:
        row.resolved_at === null
          ? null
          : (row.resolved_at as Date).toISOString(),
      resolvedWaveId: (row.resolved_wave_id as string | null) ?? null,
    };
  }

  async save(request: DispatchWaveRequest): Promise<void> {
    await this.db.query(
      `INSERT INTO dispatch_wave_requests
         (id, tenant_id, username, status, requested_at, resolved_at,
          resolved_wave_id)
       VALUES ($1, 'default', $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO UPDATE SET
         status = EXCLUDED.status,
         resolved_at = EXCLUDED.resolved_at,
         resolved_wave_id = EXCLUDED.resolved_wave_id,
         updated_at = now()`,
      [
        request.id,
        request.username,
        request.status,
        request.requestedAt,
        request.resolvedAt,
        request.resolvedWaveId,
      ],
    );
  }

  async findPendingByUsername(
    username: string,
  ): Promise<DispatchWaveRequest | null> {
    const found = await this.db.query(
      `SELECT * FROM dispatch_wave_requests
        WHERE username = $1 AND status = 'Chờ xử lý'
        ORDER BY requested_at ASC, id ASC LIMIT 1`,
      [username],
    );
    const rows = found.rows as Array<Record<string, unknown>>;
    return rows.length > 0 ? this.toRequest(rows[0]) : null;
  }

  async listPending(): Promise<DispatchWaveRequest[]> {
    const found = await this.db.query(
      `SELECT * FROM dispatch_wave_requests
        WHERE status = 'Chờ xử lý'
        ORDER BY requested_at ASC, id ASC`,
    );
    return (found.rows as Array<Record<string, unknown>>).map((row) =>
      this.toRequest(row),
    );
  }

  async list(): Promise<DispatchWaveRequest[]> {
    const found = await this.db.query(
      `SELECT * FROM dispatch_wave_requests
        ORDER BY requested_at ASC, id ASC`,
    );
    return (found.rows as Array<Record<string, unknown>>).map((row) =>
      this.toRequest(row),
    );
  }
}
