-- SPDX-License-Identifier: Apache-2.0
-- Migration 040: audit append-only (WORM) + index tra cứu.
--
-- audit_log giữ chuỗi hash toàn cục; sửa/xóa trực tiếp sẽ phá chuỗi. Trigger
-- dưới đây chặn UPDATE/DELETE/TRUNCATE ở tầng DB để WORM không chỉ là quy ước.
-- Index phục vụ màn hình tra cứu audit theo thời gian/actor/action/order.

CREATE OR REPLACE FUNCTION core.audit_log_append_only()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only (WORM): % is not allowed', TG_OP
    USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_log_append_only ON core.audit_log;
CREATE TRIGGER trg_audit_log_append_only
  BEFORE UPDATE OR DELETE ON core.audit_log
  FOR EACH ROW EXECUTE FUNCTION core.audit_log_append_only();

DROP TRIGGER IF EXISTS trg_audit_log_no_truncate ON core.audit_log;
CREATE TRIGGER trg_audit_log_no_truncate
  BEFORE TRUNCATE ON core.audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION core.audit_log_append_only();

CREATE INDEX IF NOT EXISTS idx_audit_log_at
  ON core.audit_log (at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_actor
  ON core.audit_log (actor);
CREATE INDEX IF NOT EXISTS idx_audit_log_action
  ON core.audit_log (action);
CREATE INDEX IF NOT EXISTS idx_audit_log_order
  ON core.audit_log (order_id);
