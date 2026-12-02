#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail

: "${POSTGRES_USER:?POSTGRES_USER is required}"
: "${ORDERTOWER_DB_PASSWORD:?ORDERTOWER_DB_PASSWORD is required}"
# Role OMS chỉ DML, không DDL. Mặc định dùng cùng mật khẩu với role app
# nhưng khác username; production nên đặt ORDERTOWER_OMS_DB_PASSWORD riêng.
: "${ORDERTOWER_OMS_DB_PASSWORD:=${ORDERTOWER_DB_PASSWORD}}"
export ORDERTOWER_OMS_DB_PASSWORD

# Safe to rerun on existing volumes; psql quotes the password as a SQL literal.
psql --set ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<'SQL'
\getenv app_password ORDERTOWER_DB_PASSWORD
\getenv oms_password ORDERTOWER_OMS_DB_PASSWORD
BEGIN;
SELECT 'CREATE ROLE ordertower_app LOGIN'
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'ordertower_app')
\gexec
ALTER ROLE ordertower_app WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
  NOREPLICATION NOBYPASSRLS PASSWORD :'app_password';
SELECT 'CREATE ROLE ordertower_oms LOGIN'
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'ordertower_oms')
\gexec
ALTER ROLE ordertower_oms WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
  NOREPLICATION NOBYPASSRLS PASSWORD :'oms_password';
REVOKE ALL ON DATABASE ordertower FROM PUBLIC;
GRANT CONNECT, TEMPORARY, CREATE ON DATABASE ordertower TO ordertower_app;
GRANT CONNECT, TEMPORARY ON DATABASE ordertower TO ordertower_oms;
REVOKE CONNECT ON DATABASE keycloak FROM PUBLIC;
GRANT CONNECT ON DATABASE keycloak TO keycloak;
COMMIT;

\connect ordertower
BEGIN;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO ordertower_app;
-- Tier 1 core schema. App role owns it so migration 031 can move core tables.
CREATE SCHEMA IF NOT EXISTS core AUTHORIZATION ordertower_app;
GRANT USAGE, CREATE ON SCHEMA core TO ordertower_app;
-- Tier 3 OMS schema. App role owns it so migration 032 can move OMS tables.
CREATE SCHEMA IF NOT EXISTS oms AUTHORIZATION ordertower_app;
GRANT USAGE, CREATE ON SCHEMA oms TO ordertower_app;
-- OMS chỉ đọc/ghi dữ liệu, không tạo bảng hay chạy migration.
GRANT USAGE ON SCHEMA public, core, oms TO ordertower_oms;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public, core, oms
  TO ordertower_oms;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public, core, oms TO ordertower_oms;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public, core, oms TO ordertower_oms;
ALTER DEFAULT PRIVILEGES FOR ROLE ordertower_app IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ordertower_oms;
ALTER DEFAULT PRIVILEGES FOR ROLE ordertower_app IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO ordertower_oms;
ALTER DEFAULT PRIVILEGES FOR ROLE ordertower_app IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO ordertower_oms;
ALTER DEFAULT PRIVILEGES FOR ROLE ordertower_app IN SCHEMA core
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ordertower_oms;
ALTER DEFAULT PRIVILEGES FOR ROLE ordertower_app IN SCHEMA core
  GRANT USAGE, SELECT ON SEQUENCES TO ordertower_oms;
ALTER DEFAULT PRIVILEGES FOR ROLE ordertower_app IN SCHEMA core
  GRANT EXECUTE ON FUNCTIONS TO ordertower_oms;
ALTER DEFAULT PRIVILEGES FOR ROLE ordertower_app IN SCHEMA oms
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ordertower_oms;
ALTER DEFAULT PRIVILEGES FOR ROLE ordertower_app IN SCHEMA oms
  GRANT USAGE, SELECT ON SEQUENCES TO ordertower_oms;
ALTER DEFAULT PRIVILEGES FOR ROLE ordertower_app IN SCHEMA oms
  GRANT EXECUTE ON FUNCTIONS TO ordertower_oms;
COMMIT;
SQL
