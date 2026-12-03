-- SPDX-License-Identifier: Apache-2.0
-- Migration 043: PostgREST tenant context + RLS-aware read views (core).
--
-- APISIX xác thực JWT rồi chuyển userinfo (base64 JSON) qua X-Userinfo.
-- Pre-request function đọc header, set app.tenant_id cho transaction; view
-- lọc theo tenant đó. Vẫn giữ role ordertower_read chỉ SELECT.

CREATE OR REPLACE FUNCTION api.set_tenant()
RETURNS void AS $$
DECLARE
  raw text;
  claims jsonb;
BEGIN
  raw := (COALESCE(current_setting('request.headers', true), '{}')::json
          ->> 'x-userinfo');
  IF raw IS NULL OR raw = '' THEN
    claims := '{}'::jsonb;
  ELSE
    BEGIN
      claims := raw::jsonb;
    EXCEPTION WHEN others THEN
      BEGIN
        claims := convert_from(decode(raw, 'base64'), 'UTF8')::jsonb;
      EXCEPTION WHEN others THEN
        claims := '{}'::jsonb;
      END;
    END;
  END IF;
  PERFORM set_config(
    'app.tenant_id',
    COALESCE(NULLIF(claims ->> 'tenant_id', ''), 'default'),
    true
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'ordertower_read') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION api.set_tenant() TO ordertower_read';
  END IF;
END
$$;

CREATE OR REPLACE VIEW api.workflow_summary AS
SELECT definition_id,
       current_state,
       status,
       count(*)::int AS total
  FROM core.workflow_instances
 WHERE tenant_id = COALESCE(current_setting('app.tenant_id', true), 'default')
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
  FROM core.audit_log
 WHERE tenant_id = COALESCE(current_setting('app.tenant_id', true), 'default');

CREATE OR REPLACE VIEW api.approval_summary AS
SELECT type,
       status,
       count(*)::int AS total
  FROM core.approvals
 WHERE tenant_id = COALESCE(current_setting('app.tenant_id', true), 'default')
 GROUP BY type, status;

CREATE OR REPLACE VIEW api.file_summary AS
SELECT kind,
       status,
       count(*)::int AS total
  FROM core.files
 WHERE tenant_id = COALESCE(current_setting('app.tenant_id', true), 'default')
 GROUP BY kind, status;
