-- SPDX-License-Identifier: Apache-2.0
-- Migration 033: cấp quyền schema `oms` cho role DML-only sau migration 032.
--
-- Migration 032 tạo schema `oms` trên volume đã có dữ liệu, trong khi init
-- script chỉ chạy lúc volume trống. Bước này bảo đảm role `ordertower_oms`
-- có USAGE/DML trên schema mới mà không cần chạy tay `make db-roles`.
-- Nếu role chưa tồn tại (deploy không tách role), migration là no-op.

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'ordertower_oms') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA oms TO ordertower_oms';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA oms TO ordertower_oms';
    EXECUTE 'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA oms TO ordertower_oms';
    EXECUTE 'GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA oms TO ordertower_oms';
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE ordertower_app IN SCHEMA oms GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ordertower_oms';
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE ordertower_app IN SCHEMA oms GRANT USAGE, SELECT ON SEQUENCES TO ordertower_oms';
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE ordertower_app IN SCHEMA oms GRANT EXECUTE ON FUNCTIONS TO ordertower_oms';
  END IF;
END
$$;
