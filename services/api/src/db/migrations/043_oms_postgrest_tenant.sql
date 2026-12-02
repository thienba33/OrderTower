-- SPDX-License-Identifier: Apache-2.0
-- Migration 043 (OMS): PostgREST tenant context + RLS-aware read views.
-- APISIX chuyển X-Userinfo (base64 JSON) sau khi xác thực JWT; pre-request
-- function set app.tenant_id để view chỉ trả dữ liệu tenant hiện tại.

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

CREATE OR REPLACE VIEW api.order_summary AS
SELECT state,
       channel_id,
       count(*)::int AS total
  FROM oms.orders
 WHERE tenant_id = COALESCE(current_setting('app.tenant_id', true), 'default')
 GROUP BY state, channel_id;

CREATE OR REPLACE VIEW api.inventory_status AS
SELECT sku,
       name,
       unit,
       stock,
       reserved
  FROM oms.inventory
 WHERE tenant_id = COALESCE(current_setting('app.tenant_id', true), 'default');

CREATE OR REPLACE VIEW api.shipment_summary AS
SELECT status,
       count(*)::int AS total
  FROM oms.shipments
 WHERE tenant_id = COALESCE(current_setting('app.tenant_id', true), 'default')
 GROUP BY status;
