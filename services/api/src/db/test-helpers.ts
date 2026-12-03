// SPDX-License-Identifier: Apache-2.0
import { newDb } from 'pg-mem';
import type { Pool } from 'pg';
import { DbService } from './db.service';

// Tạo DbService chạy trên Postgres ảo của pg-mem, có migration đã áp dụng.
// Mỗi lần gọi tạo 1 DB ảo mới, độc lập với các test khác. Dùng cho kiểm thử
// kho Postgres và kiểm thử toàn app mà không cần máy chủ Postgres.
export async function createTestDbService(): Promise<DbService> {
  const memDb = newDb();
  const { Pool: MemPool } = memDb.adapters.createPg();
  const pool = new MemPool() as unknown as Pool;
  const service = new DbService(pool);
  await service.onModuleInit();
  // pg-mem bỏ qua migration 031-056 (schema split + bảng OMS mới). Tạo các
  // bảng dev thêm sau này ở dạng unqualified để test toàn app vẫn chạy.
  await service.query(`
    CREATE TABLE IF NOT EXISTS warehouse_wave_requests (
      id TEXT NOT NULL PRIMARY KEY,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      username TEXT NOT NULL,
      status TEXT NOT NULL,
      requested_at TIMESTAMPTZ NOT NULL,
      resolved_at TIMESTAMPTZ,
      resolved_proposal_id TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_warehouse_wave_requests_status
      ON warehouse_wave_requests (status);
    CREATE INDEX IF NOT EXISTS idx_warehouse_wave_requests_username
      ON warehouse_wave_requests (username);
    CREATE TABLE IF NOT EXISTS cskh_agent_status (
      username TEXT NOT NULL PRIMARY KEY,
      status TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE tickets ADD COLUMN decided_by TEXT;
    ALTER TABLE tickets ADD COLUMN decided_at TIMESTAMPTZ;
    ALTER TABLE tickets ADD COLUMN decision_reason TEXT;
    CREATE TABLE IF NOT EXISTS dispatch_waves (
      id TEXT NOT NULL PRIMARY KEY,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      driver_id TEXT NOT NULL,
      vehicle_id TEXT NOT NULL,
      status TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      completed_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS idx_dispatch_waves_driver
      ON dispatch_waves (driver_id);
    CREATE INDEX IF NOT EXISTS idx_dispatch_waves_status
      ON dispatch_waves (status);
    CREATE TABLE IF NOT EXISTS dispatch_wave_items (
      wave_id TEXT NOT NULL,
      order_id TEXT NOT NULL,
      position INTEGER NOT NULL,
      shipment_id TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (wave_id, order_id)
    );
    CREATE INDEX IF NOT EXISTS idx_dispatch_wave_items_order
      ON dispatch_wave_items (order_id);
    CREATE INDEX IF NOT EXISTS idx_dispatch_wave_items_shipment
      ON dispatch_wave_items (shipment_id);
    CREATE TABLE IF NOT EXISTS dispatch_wave_requests (
      id TEXT NOT NULL PRIMARY KEY,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      username TEXT NOT NULL,
      status TEXT NOT NULL,
      requested_at TIMESTAMPTZ NOT NULL,
      resolved_at TIMESTAMPTZ,
      resolved_wave_id TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_dispatch_wave_requests_status
      ON dispatch_wave_requests (status);
    CREATE INDEX IF NOT EXISTS idx_dispatch_wave_requests_username
      ON dispatch_wave_requests (username);
  `);
  return service;
}
