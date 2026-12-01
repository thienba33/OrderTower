// SPDX-License-Identifier: Apache-2.0
import type { AuditService } from '../audit/audit.service';
import type { DbService } from '../db/db.service';
import { CatalogService } from './catalog.service';

function buildService(options?: {
  tables?: Array<{ name: string; row_estimate: number }>;
  count?: number;
  auditValid?: boolean;
}): CatalogService {
  const tables = options?.tables ?? [
    { name: 'orders', row_estimate: 10 },
    { name: 'audit_log', row_estimate: 20 },
    { name: 'bi_feedback', row_estimate: 0 },
    { name: 'assistant_conversations', row_estimate: 0 },
  ];
  const db = {
    query: jest.fn(async (sql: string) => {
      if (sql.includes('pg_class')) {
        return { rows: tables };
      }
      return { rows: [{ count: options?.count ?? 0 }] };
    }),
  } as unknown as DbService;
  const audit = {
    verify: jest.fn(async () => ({
      valid: options?.auditValid ?? true,
      checked: 20,
      brokenAt: null,
    })),
  } as unknown as AuditService;
  return new CatalogService(db, audit);
}

describe('CatalogService', () => {
  it('gom bảng theo domain core/oms/analytics/ai', async () => {
    const service = buildService();
    const tables = await service.tables();
    expect(tables).toEqual([
      { name: 'orders', domain: 'oms', rowEstimate: 10 },
      { name: 'audit_log', domain: 'core', rowEstimate: 20 },
      { name: 'bi_feedback', domain: 'analytics', rowEstimate: 0 },
      { name: 'assistant_conversations', domain: 'ai', rowEstimate: 0 },
    ]);
  });

  it('trả quality score 100 khi mọi check pass', async () => {
    const service = buildService();
    const report = await service.quality();
    expect(report.total).toBe(8);
    expect(report.passed).toBe(8);
    expect(report.score).toBe(100);
    expect(report.checks.every((check) => check.status === 'pass')).toBe(true);
  });

  it('đánh fail khi có dữ liệu lỗi và audit hỏng', async () => {
    const service = buildService({ count: 2, auditValid: false });
    const report = await service.quality();
    expect(report.score).toBeLessThan(100);
    expect(report.checks.find((check) => check.key === 'audit.chain')?.status).toBe(
      'fail',
    );
    expect(report.checks.find((check) => check.key === 'orders.phone')?.status).toBe(
      'fail',
    );
  });
});
