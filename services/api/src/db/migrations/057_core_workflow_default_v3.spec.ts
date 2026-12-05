// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { newDb } from 'pg-mem';
import type { Pool } from 'pg';

// Migration 057 bị bỏ qua trong skip-list pg-mem của DbService
// (db.service.ts): trên Postgres thật, migration 031 đã chuyển bảng
// workflow_active_versions sang schema `core`, nhưng 031-056 đều bị skip
// trên pg-mem nên schema `core` và bảng trong đó không tồn tại ở harness.
// Vì vậy test này chạy riêng file 057 trên pg-mem: tự tạo schema `core`
// và bảng với đúng cột của migration 015 (bảng gốc trước khi 031 chuyển
// schema), rồi áp dụng đúng nội dung file 057 đọc từ đĩa.
// Hồi quy: 057 từng ghi version 'v3' trong khi key definition trong
// order-flow.v3.json là "3", khiến WorkflowService bỏ qua version lạ
// rồi fallback về v1.
describe('Migration 057 (core workflow default v3)', () => {
  it("ghi version '3' cho order-flow, khớp key definition trong order-flow.v3.json", async () => {
    const memDb = newDb();
    const { Pool: MemPool } = memDb.adapters.createPg();
    const pool = new MemPool() as unknown as Pool;
    try {
      await pool.query(`
        CREATE SCHEMA core;
        CREATE TABLE core.workflow_active_versions (
          definition_id TEXT NOT NULL,
          version TEXT NOT NULL,
          updated_by TEXT NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (definition_id)
        );
      `);
      const sql = readFileSync(
        join(__dirname, '057_core_workflow_default_v3.sql'),
        'utf-8',
      );
      await pool.query(sql);
      const result = await pool.query(
        'SELECT definition_id, version, updated_by FROM core.workflow_active_versions',
      );
      expect(result.rows).toEqual([
        { definition_id: 'order-flow', version: '3', updated_by: 'seed' },
      ]);
      const definition = JSON.parse(
        readFileSync(
          join(
            __dirname,
            '..',
            '..',
            'workflow',
            'definitions',
            'order-flow.v3.json',
          ),
          'utf-8',
        ),
      ) as { definitionId: string; version: string };
      expect(definition.definitionId).toBe('order-flow');
      expect(definition.version).toBe('3');
      expect(result.rows[0].version).toBe(definition.version);
      // Chạy lại: ON CONFLICT DO NOTHING nên không thêm dòng, không lỗi.
      await pool.query(sql);
      const second = await pool.query(
        'SELECT definition_id, version FROM core.workflow_active_versions',
      );
      expect(second.rows).toHaveLength(1);
      expect(second.rows[0]).toEqual({
        definition_id: 'order-flow',
        version: '3',
      });
    } finally {
      await pool.end();
    }
  });
});
