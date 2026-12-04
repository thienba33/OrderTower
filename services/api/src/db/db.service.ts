// SPDX-License-Identifier: Apache-2.0
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { Pool } from 'pg';
import { TenantContextService } from '../tenant/tenant-context.service';
import type { Queryable, QueryResultLike, Transactional } from './db.types';
import {
  buildTenancyRlsSql,
  type TenancyScope,
} from './tenancy-rls';

function normalizeSearchPath(value: string | undefined): string {
  const raw = (value ?? 'public').trim();
  if (!/^[a-zA-Z0-9_]+(,[a-zA-Z0-9_]+)*$/.test(raw)) {
    throw new Error(
      `DB_SEARCH_PATH không hợp lệ: "${raw}". Chỉ cho phép schema cách nhau bởi dấu phẩy.`,
    );
  }
  return raw;
}

function normalizeMigrationScope(value: string | undefined): TenancyScope {
  const raw = (value ?? 'all').trim();
  if (raw !== 'all' && raw !== 'core' && raw !== 'oms') {
    throw new Error(
      `DB_MIGRATION_SCOPE không hợp lệ: "${raw}". Chỉ nhận all, core hoặc oms.`,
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
  // Chỉ core-api chạy migration/RLS. OMS dùng role DML-only và chờ schema
  // sẵn sàng, tránh hai tiến trình cùng DDL.
  private readonly migrationsEnabled: boolean;
  private readonly migrationWaitMs: number;
  private readonly appRole: string;
  // Sau khi tách database vật lý, core chỉ chạy migration core và OMS chỉ
  // chạy migration OMS. 'all' giữ hành vi cũ cho database chung/pg-mem.
  private readonly migrationScope: TenancyScope;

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
    this.migrationsEnabled = process.env.DB_RUN_MIGRATIONS !== 'false';
    this.appRole = process.env.DB_APP_ROLE === 'oms' ? 'oms' : 'core';
    this.migrationScope = normalizeMigrationScope(
      process.env.DB_MIGRATION_SCOPE,
    );
    this.migrationWaitMs = Number(process.env.DB_MIGRATION_WAIT_MS ?? 60000);
    if (!Number.isFinite(this.migrationWaitMs) || this.migrationWaitMs <= 0) {
      throw new Error(
        `DB_MIGRATION_WAIT_MS không hợp lệ: "${process.env.DB_MIGRATION_WAIT_MS}".`,
      );
    }
    if (pool) {
      this.pool = pool;
      return;
    }
    // OMS dùng role DML-only qua OMS_DATABASE_URL; core-api chỉ đọc
    // DATABASE_URL. DB_APP_ROLE=oms tránh việc core-api vô tình dùng URL OMS
    // khi secret dùng chung envFrom. Nếu chưa cấu hình role riêng, OMS
    // fallback DATABASE_URL.
    const url =
      this.appRole === 'oms'
        ? process.env.OMS_DATABASE_URL?.trim() || process.env.DATABASE_URL
        : process.env.DATABASE_URL;
    if (!url) {
      throw new Error(
        'Thiếu biến môi trường DATABASE_URL. Đặt DATABASE_URL trong .env (xem .env.example) rồi khởi động lại API.',
      );
    }
    const parsed = new URL(url);
    this.logger.log(
      `Kết nối DB ${parsed.host}${parsed.pathname} user=${decodeURIComponent(parsed.username)} ` +
        `role=${this.appRole} search_path=${this.searchPath} migrations=${this.migrationsEnabled}`,
    );
    this.pool = new Pool({
      connectionString: url,
      // OMS chờ schema lúc khởi động; đặt timeout để lỗi rõ thay vì treo.
      connectionTimeoutMillis: 5000,
    });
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
    if (!this.migrationsEnabled) {
      await this.waitForSchema();
      this.logger.log(
        'Bỏ qua migration/RLS (DB_RUN_MIGRATIONS=false); schema do core-api quản lý.',
      );
      return;
    }
    await this.runMigrations();
    if (this.useTenantRls) {
      await this.applyTenancyRls();
    }
  }

  // OMS khởi động có thể nhanh hơn core-api. Chờ bảng lõi tồn tại và RLS đã
  // bật thay vì chạy DDL trùng lặp. Dùng pg_class nên role DML-only đọc được.
  private async waitForSchema(): Promise<void> {
    const schema = this.appRole === 'oms' ? 'oms' : 'core';
    const table = this.appRole === 'oms' ? 'orders' : 'workflow_instances';
    const deadline = Date.now() + this.migrationWaitMs;
    for (;;) {
      try {
        const result = await this.query(
          `SELECT 1
             FROM pg_class c
             JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = $1
              AND c.relname = $2
              AND c.relrowsecurity
              AND c.relforcerowsecurity
            LIMIT 1`,
          [schema, table],
        );
        if (result.rows.length > 0) {
          return;
        }
      } catch {
        // DB/bảng chưa sẵn sàng; tiếp tục chờ.
      }
      if (Date.now() >= deadline) {
        throw new Error(
          `Schema ${schema} chưa sẵn sàng sau ${this.migrationWaitMs}ms. ` +
            'Chạy migration (db-migrate) trước khi khởi động API.',
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  // Tạo trigger gán tenant_id và bật RLS. Idempotent để restart vẫn an toàn.
  private async applyTenancyRls(): Promise<void> {
    await this.query(buildTenancyRlsSql(this.migrationScope));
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
      .filter((file) => this.matchesMigrationScope(file))
      .sort();
    for (const file of files) {
      const version = file.replace(/\.sql$/, '');
      if (appliedSet.has(version)) {
        continue;
      }
      // pg-mem không hỗ trợ ALTER TABLE ... SET SCHEMA/GRANT nâng cao.
      if (
        !this.useTenantRls &&
        [
          '031_schema_split',
          '032_oms_schema',
          '033_oms_grants',
          '034_audit_outbox',
          '035_outbox_relay_policy',
          '036_oms_audit_outbox',
          '037_oms_id_counters',
          '038_oms_outbox',
          '039_workflow_compensations',
          '040_core_audit_worm_search',
          '041_core_workflow_definitions',
          '041_oms_workflow_definitions',
          '042_core_read_views',
          '042_oms_read_views',
          '043_core_postgrest_tenant',
          '043_oms_postgrest_tenant',
          '044_core_audit_checkpoints',
          '045_core_workflow_delegations',
          '046_core_bpmn_runtime',
          '047_core_file_versions',
          '048_core_audit_checkpoint_replica',
          '049_core_forms',
          '050_oms_postgis',
          '051_oms_warehouse_wave_requests',
          '052_oms_cskh_agent_status',
          '053_oms_dispatch_waves',
          '054_oms_order_coordinates',
          '055_oms_order_stock_reserved',
          '056_oms_ticket_approval',
          '057_core_workflow_default_v3',
        ].includes(version)
      ) {
        this.logger.warn(`Bỏ qua ${version} trên pg-mem.`);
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

  // Quy ước tên file: migration của OMS chứa token `_oms_` (ví dụ
  // 040_oms_workflow_compensations.sql); còn lại thuộc core. Database chung
  // hoặc pg-mem dùng scope 'all' để giữ nguyên lịch sử 001-039.
  private matchesMigrationScope(file: string): boolean {
    if (this.migrationScope === 'all') {
      return true;
    }
    const isOms = /(^|_)oms(_|\.)/.test(file);
    return this.migrationScope === 'oms' ? isOms : !isOms;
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
