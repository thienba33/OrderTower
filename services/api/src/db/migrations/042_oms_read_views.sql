-- SPDX-License-Identifier: Apache-2.0
-- Migration 042 (OMS): view read-only cho PostgREST (OMS).
--
-- Chỉ expose tổng hợp/tồn kho, không customer/phone/address hay dữ liệu PII.

CREATE SCHEMA IF NOT EXISTS api;

CREATE OR REPLACE VIEW api.order_summary AS
SELECT state,
       channel_id,
       count(*)::int AS total
  FROM oms.orders
 GROUP BY state, channel_id;

CREATE OR REPLACE VIEW api.inventory_status AS
SELECT sku,
       name,
       unit,
       stock,
       reserved
  FROM oms.inventory;

CREATE OR REPLACE VIEW api.shipment_summary AS
SELECT status,
       count(*)::int AS total
  FROM oms.shipments
 GROUP BY status;

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'ordertower_read') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA api TO ordertower_read';
    EXECUTE 'GRANT SELECT ON ALL TABLES IN SCHEMA api TO ordertower_read';
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE ordertower_app IN SCHEMA api GRANT SELECT ON TABLES TO ordertower_read';
  END IF;
END
$$;
