// SPDX-License-Identifier: Apache-2.0

// Bảng nghiệp vụ có tenant_id và RLS. audit_log có tenant_id nhưng giữ chuỗi
// hash toàn cục nên chỉ gắn trigger gán tenant, không bật RLS.
// Sau khi tách database vật lý, core và OMS mỗi bên chỉ áp RLS cho bảng của
// mình; scope 'all' giữ hành vi cũ cho database chung/pg-mem.
export const CORE_TENANT_RLS_TABLES: readonly string[] = [
  'workflow_instances',
  'workflow_instance_history',
  'approvals',
  'files',
  'outbox_events',
  'notifications',
];

export const OMS_TENANT_RLS_TABLES: readonly string[] = [
  'orders',
  'order_history',
  'inventory',
  'shipments',
  'shipment_history',
  'vehicles',
  'drivers',
  'delivery_events',
  'channels',
  'returns',
  'customers',
  'assignments',
  'call_logs',
  'restricted_flags',
  'bi_recommendations',
  'bi_feedback',
  'dx_score_snapshots',
  'tickets',
  'telemetry_readings',
  'archive_runs',
  'order_archive_manifest',
  'automation_runs',
  'assistant_conversations',
  'assistant_rate_limits',
  'assistant_write_drafts',
  'outbox_events',
];

export const TENANT_RLS_TABLES: readonly string[] = [
  ...new Set([...CORE_TENANT_RLS_TABLES, ...OMS_TENANT_RLS_TABLES]),
];

export const TENANT_TRIGGER_ONLY_TABLES: readonly string[] = ['audit_log'];

export type TenancyScope = 'all' | 'core' | 'oms';

const TENANT_EXPRESSION =
  "COALESCE(NULLIF(current_setting('app.tenant_id', true), ''), 'default')";

function rlsTablesFor(scope: TenancyScope): readonly string[] {
  if (scope === 'core') {
    return CORE_TENANT_RLS_TABLES;
  }
  if (scope === 'oms') {
    return OMS_TENANT_RLS_TABLES;
  }
  return TENANT_RLS_TABLES;
}

function triggerOnlyTablesFor(scope: TenancyScope): readonly string[] {
  return scope === 'oms' ? [] : TENANT_TRIGGER_ONLY_TABLES;
}

// SQL idempotent: chạy lại mỗi lần khởi động vẫn an toàn. Trigger gán
// tenant_id trước khi RLS WITH CHECK chạy; policy lọc đọc/ghi theo tenant.
export function buildTenancyRlsSql(scope: TenancyScope = 'all'): string {
  const statements = [
    `CREATE OR REPLACE FUNCTION ordertower_set_tenant_id()
     RETURNS trigger AS $$
     BEGIN
       NEW.tenant_id := ${TENANT_EXPRESSION};
       RETURN NEW;
     END;
     $$ LANGUAGE plpgsql`,
  ];
  for (const table of triggerOnlyTablesFor(scope)) {
    statements.push(
      `DROP TRIGGER IF EXISTS trg_tenant_id ON ${table}`,
      `CREATE TRIGGER trg_tenant_id
         BEFORE INSERT ON ${table}
         FOR EACH ROW EXECUTE FUNCTION ordertower_set_tenant_id()`,
    );
  }
  for (const table of rlsTablesFor(scope)) {
    statements.push(
      `DROP TRIGGER IF EXISTS trg_tenant_id ON ${table}`,
      `CREATE TRIGGER trg_tenant_id
         BEFORE INSERT ON ${table}
         FOR EACH ROW EXECUTE FUNCTION ordertower_set_tenant_id()`,
      `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`,
      `ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`,
      `DROP POLICY IF EXISTS tenant_isolation ON ${table}`,
      `CREATE POLICY tenant_isolation ON ${table}
         USING (tenant_id = ${TENANT_EXPRESSION})
         WITH CHECK (tenant_id = ${TENANT_EXPRESSION})`,
    );
  }
  return `${statements.join(';\n')};`;
}
