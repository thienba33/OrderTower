// SPDX-License-Identifier: Apache-2.0
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { Pool } from 'pg';
import { TenantContextService } from '../tenant/tenant-context.service';
import type { Queryable, QueryResultLike, Transactional } from './db.types';
import { buildTenancyRlsSql } from './tenancy-rls';

function normalizeSearchPath(value: string | undefined): string {
  const raw = (value ?? 'public').trim();
  if (!/^[a-zA-Z0-9_]+(,[a-zA-Z0-9_]+)*$/.test(raw)) {
    throw new Error(
      `DB_SEARCH_PATH không hợp lệ: "${raw}". Chỉ cho phép schema cách nhau bởi dấu phẩy.`,
    );
  }
  return raw;
}

// Kết nối Postgres và chạy migration có phiên bản. Pool lấy từ DATABASE_URL;
// thiếu biến thì chặn khởi động với lỗi rõ ràng. Migration chạy 1 lần lúc
// khởi động, mỗi tệp trong 1 giao dịch riêng, phiên bản đã áp dụng ghi vào
// bảng schema_migrations nên chạy lại là không làm gì thêm.
@Injectable()
export class DbService implements Transactional, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DbService.name);
  private readonly pool: Pool;
  // Khi nhận pool từ ngoài (pg-mem trong test), bỏ RLS/tenant trigger vì
  // pg-mem không hỗ trợ. Khi tự tạo pool từ DATABASE_URL (runtime), bật.
  private readonly useTenantRls: boolean;
  // Tier 1 dùng core,public; Tier 3 dùng public,core. Migration luôn chạy
  // với public để không tạo nhầm bảng OMS vào schema core trên DB mới.
  private readonly searchPath: string;

  // pool chỉ dùng cho kiểm thử: truyền pool của pg-mem để chạy trên DB ảo
  // mà không cần máy chủ Postgres. Khi không truyền, đọc DATABASE_URL.
  // @Optional() là bắt buộc: nếu không có, Nest thấy tham số kiểu Pool
  // trong metadata và đòi 1 provider Pool trong DbModule, rồi chặn khởi
  // động với UnknownDependenciesException dù tham số này là tùy chọn.
  // Kiểm thử gọi trực tiếp new DbService(pool) nên không bị ảnh hưởng.
  constructor(
    @Optional() pool?: Pool,
    @Optional() private readonly tenantContext?: TenantContextService,
  ) {
    this.useTenantRls = pool === undefined;
    this.searchPath = normalizeSearchPath(process.env.DB_SEARCH_PATH);
    if (pool) {
      this.pool = pool;
      return;
    }
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error(
        'Thiếu biến môi trường DATABASE_URL. Đặt DATABASE_URL trong .env (xem .env.example) rồi khởi động lại API.',
      );
    }
    this.pool = new Pool({ connectionString: url });
  }

  private tenantId(): string {
    return this.tenantContext?.getTenantId() ?? 'default';
  }

  async query(text: string, params?: unknown[]): Promise<QueryResultLike> {
    if (!this.useTenantRls) {
      return this.pool.query(text, params);
    }
    // Mỗi query chạy trong transaction ngắn để set_config(..., true) chỉ
    // ảnh hưởng connection hiện tại, không rò tenant sang request sau.
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('search_path', $1, true)", [
        this.searchPath,
      ]);
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [
        this.tenantId(),
      ]);
      const result = await client.query(text, params);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async withTransaction<T>(
    fn: (client: Queryable) => Promise<T>,
    searchPath: string = this.searchPath,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      if (this.useTenantRls) {
        await client.query("SELECT set_config('search_path', $1, true)", [
          normalizeSearchPath(searchPath),
        ]);
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [
          this.tenantId(),
        ]);
      }
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async onModuleInit(): Promise<void> {
    await this.runMigrations();
    if (this.useTenantRls) {
      await this.applyTenancyRls();
    }
  }

  // Tạo trigger gán tenant_id và bật RLS. Idempotent để restart vẫn an toàn.
  private async applyTenancyRls(): Promise<void> {
    await this.query(buildTenancyRlsSql());
    this.logger.log('Đã áp dụng RLS tenant cho các bảng nghiệp vụ.');
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async runMigrations(): Promise<void> {
    // Ghi chú về pg-mem: CREATE TABLE IF NOT EXISTS có ràng buộc (khóa chính,
    // NOT NULL, DEFAULT) chạy lần 2 trên bảng đã tồn tại sẽ lỗi trong pg-mem
    // 3.0.14, dù Postgres thật bỏ qua đúng. Vì vậy runner KHÔNG tự tạo bảng
    // schema_migrations; migration 001 tạo nó khi DB còn trống. Runner chỉ
    // đọc danh sách đã áp dụng, bảng chưa có nghĩa là chưa áp dụng gì.
    const appliedSet = await this.readAppliedVersions();
    const dir = this.resolveMigrationsDir();
    const files = readdirSync(dir)
      .filter((file) => file.endsWith('.sql'))
      .sort();
    for (const file of files) {
      const version = file.replace(/\.sql$/, '');
      if (appliedSet.has(version)) {
        continue;
      }
      // pg-mem không hỗ trợ ALTER TABLE ... SET SCHEMA; test vẫn dùng public.
      if (!this.useTenantRls && version === '031_schema_split') {
        this.logger.warn('Bỏ qua 031_schema_split trên pg-mem.');
        continue;
      }
      const sql = readFileSync(join(dir, file), 'utf-8');
      await this.withTransaction(async (client) => {
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (version) VALUES ($1)',
          [version],
        );
      }, 'public');
      this.logger.log(`Đã áp dụng migration ${version}.`);
    }
  }

  // Trả về tập phiên bản đã áp dụng; bảng chưa tồn tại nghĩa là chưa có gì.
  private async readAppliedVersions(): Promise<Set<string>> {
    try {
      const applied = await this.query(
        'SELECT version FROM schema_migrations ORDER BY version',
      );
      return new Set(
        (applied.rows as Array<{ version: string }>).map(
          (row) => row.version,
        ),
      );
    } catch {
      return new Set<string>();
    }
  }

  private resolveMigrationsDir(): string {
    // Gói build copy tệp migration vào dist/db/migrations (xem nest-cli.json),
    // còn khi chạy từ mã nguồn thì tệp nằm ở src/db/migrations.
    return join(__dirname, 'migrations');
  }
}
