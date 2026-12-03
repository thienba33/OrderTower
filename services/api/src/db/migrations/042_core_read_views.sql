-- SPDX-License-Identifier: Apache-2.0
-- Migration 042: view read-only cho PostgREST (core).
--
-- Chỉ expose dữ liệu tổng hợp/không PII. View chạy với quyền owner nên vẫn
-- chịu RLS của bảng gốc; role ordertower_read chỉ được SELECT trên schema api.

CREATE SCHEMA IF NOT EXISTS api;

CREATE OR REPLACE VIEW api.workflow_summary AS
SELECT definition_id,
       current_state,
       status,
       count(*)::int AS total
  FROM core.workflow_instances
 GROUP BY definition_id, current_state, status;

CREATE OR REPLACE VIEW api.audit_recent AS
SELECT seq,
       at,
       actor,
       role,
       action,
       order_id,
       from_state,
       to_state
  FROM core.audit_log;

CREATE OR REPLACE VIEW api.approval_summary AS
SELECT type,
       status,
       count(*)::int AS total
  FROM core.approvals
 GROUP BY type, status;

CREATE OR REPLACE VIEW api.file_summary AS
SELECT kind,
       status,
       count(*)::int AS total
  FROM core.files
 GROUP BY kind, status;

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'ordertower_read') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA api TO ordertower_read';
    EXECUTE 'GRANT SELECT ON ALL TABLES IN SCHEMA api TO ordertower_read';
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE ordertower_app IN SCHEMA api GRANT SELECT ON TABLES TO ordertower_read';
  END IF;
END
$$;
