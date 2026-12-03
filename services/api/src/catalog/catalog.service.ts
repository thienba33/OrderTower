// SPDX-License-Identifier: Apache-2.0
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { DbService } from '../db/db.service';
import type {
  CatalogDomain,
  CatalogTable,
  QualityCheck,
  QualityReport,
} from './catalog.types';

const CORE_TABLES = [
  'approvals',
  'audit_log',
  'files',
  'id_counters',
  'notifications',
  'outbox_events',
  'workflow_active_versions',
  'workflow_instance_history',
  'workflow_instances',
];

const ANALYTICS_TABLES = [
  'archive_runs',
  'order_archive_manifest',
  'bi_feedback',
  'bi_recommendations',
  'dx_score_snapshots',
];

const AI_TABLES = [
  'ai_assignment_proposals',
  'assistant_conversations',
  'assistant_rate_limits',
  'assistant_write_drafts',
  'telemetry_readings',
];

function domainOf(name: string): CatalogDomain {
  if (CORE_TABLES.includes(name) || name.startsWith('workflow_')) {
    return 'core';
  }
  if (ANALYTICS_TABLES.includes(name) || name.startsWith('bi_')) {
    return 'analytics';
  }
  if (AI_TABLES.includes(name) || name.startsWith('assistant_')) {
    return 'ai';
  }
  if (name === 'schema_migrations') {
    return 'system';
  }
  return 'oms';
}

@Injectable()
export class CatalogService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
  ) {}

  async tables(): Promise<CatalogTable[]> {
    const result = await this.db.query(
      `SELECT c.relname AS name,
              GREATEST(c.reltuples, 0)::bigint AS row_estimate
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname IN ('core', 'oms', 'public')
          AND c.relkind = 'r'
        ORDER BY c.relname`,
    );
    return (result.rows as Array<Record<string, unknown>>).map((row) => ({
      name: String(row.name),
      domain: domainOf(String(row.name)),
      rowEstimate: Number(row.row_estimate),
    }));
  }

  async quality(): Promise<QualityReport> {
    const [
      missingPhone,
      missingAddress,
      negativeStock,
      infectedFiles,
      duplicateOrders,
      overdueOrders,
      missingWorkflow,
      audit,
    ] = await Promise.all([
      this.count(
        "SELECT COUNT(*)::int AS count FROM orders WHERE phone IS NULL OR btrim(phone) = ''",
      ),
      this.count('SELECT COUNT(*)::int AS count FROM orders WHERE address IS NULL'),
      this.count(
        'SELECT COUNT(*)::int AS count FROM inventory WHERE stock < 0 OR reserved < 0',
      ),
      this.count(
        "SELECT COUNT(*)::int AS count FROM files WHERE status = 'infected'",
      ),
      this.count(
        `SELECT COUNT(*)::int AS count
           FROM (
             SELECT idempotency_key
               FROM orders
              GROUP BY idempotency_key
             HAVING COUNT(*) > 1
           ) duplicates`,
      ),
      this.count(
        `SELECT COUNT(*)::int AS count
           FROM orders
          WHERE state NOT IN ('Đã giao', 'Hoàn', 'Hủy')
            AND deadline IS NOT NULL
            AND deadline < now()`,
      ),
      this.count(
        'SELECT COUNT(*)::int AS count FROM orders WHERE workflow_instance_id IS NULL',
      ),
      this.audit.verify(),
    ]);

    const checks: QualityCheck[] = [
      {
        key: 'orders.phone',
        label: 'Đơn thiếu số điện thoại',
        status: missingPhone === 0 ? 'pass' : 'fail',
        value: missingPhone,
        detail: 'SĐT là bắt buộc để CSKH/tra cứu công khai.',
      },
      {
        key: 'orders.address',
        label: 'Đơn thiếu địa chỉ',
        status: missingAddress === 0 ? 'pass' : 'fail',
        value: missingAddress,
        detail: 'Địa chỉ cần cho điều xe và đối soát giao nhận.',
      },
      {
        key: 'inventory.negative',
        label: 'Tồn kho âm',
        status: negativeStock === 0 ? 'pass' : 'fail',
        value: negativeStock,
        detail: 'Tồn khả dụng và giữ chỗ không được âm.',
      },
      {
        key: 'files.infected',
        label: 'Tệp nhiễm mã độc',
        status: infectedFiles === 0 ? 'pass' : 'fail',
        value: infectedFiles,
        detail: 'ClamAV phải chặn/truy vết mọi tệp nhiễm.',
      },
      {
        key: 'orders.duplicate',
        label: 'Trùng khóa idempotency',
        status: duplicateOrders === 0 ? 'pass' : 'fail',
        value: duplicateOrders,
        detail: 'Mỗi idempotency key chỉ được có một đơn.',
      },
      {
        key: 'orders.overdue',
        label: 'Đơn quá hạn SLA',
        status: overdueOrders === 0 ? 'pass' : 'warn',
        value: overdueOrders,
        detail: 'Cảnh báo vận hành, cần điều phối xử lý.',
      },
      {
        key: 'orders.workflow',
        label: 'Đơn thiếu workflow instance',
        status: missingWorkflow === 0 ? 'pass' : 'fail',
        value: missingWorkflow,
        detail: 'Mọi đơn phải có instance để truy vết trạng thái.',
      },
      {
        key: 'audit.chain',
        label: 'Chuỗi audit hợp lệ',
        status: audit.valid ? 'pass' : 'fail',
        value: audit.valid ? `${audit.checked} bản ghi` : `hỏng tại #${audit.brokenAt ?? '?'}`,
        detail: 'Hash chain SHA-256 phải liên tục và không bị sửa.',
      },
    ];

    const passed = checks.filter((check) => check.status === 'pass').length;
    return {
      generatedAt: new Date().toISOString(),
      checks,
      passed,
      total: checks.length,
      score: Math.round((passed / checks.length) * 100),
    };
  }

  private async count(sql: string): Promise<number> {
    const result = await this.db.query(sql);
    const row = result.rows[0] as { count?: number | string } | undefined;
    return Number(row?.count ?? 0);
  }
}
