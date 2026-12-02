#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail

: "${POSTGRES_USER:?POSTGRES_USER is required}"
: "${ORDERTOWER_DB_PASSWORD:?ORDERTOWER_DB_PASSWORD is required}"
# Role OMS chỉ DML, không DDL. Mặc định dùng cùng mật khẩu với role app
# nhưng khác username; production nên đặt ORDERTOWER_OMS_DB_PASSWORD riêng.
: "${ORDERTOWER_OMS_DB_PASSWORD:=${ORDERTOWER_DB_PASSWORD}}"
# Role chỉ đọc cho PostgREST; mặc định dùng chung khẩu role app nhưng production
# nên đặt ORDERTOWER_READ_DB_PASSWORD riêng.
: "${ORDERTOWER_READ_DB_PASSWORD:=${ORDERTOWER_DB_PASSWORD}}"
export ORDERTOWER_OMS_DB_PASSWORD
export ORDERTOWER_READ_DB_PASSWORD

# Safe to rerun on existing volumes; psql quotes the password as a SQL literal.
psql --set ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<'SQL'
\getenv app_password ORDERTOWER_DB_PASSWORD
\getenv oms_password ORDERTOWER_OMS_DB_PASSWORD
\getenv read_password ORDERTOWER_READ_DB_PASSWORD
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
SELECT 'CREATE ROLE ordertower_read LOGIN'
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'ordertower_read')
\gexec
ALTER ROLE ordertower_read WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
  NOREPLICATION NOBYPASSRLS PASSWORD :'read_password';
COMMIT;
-- CREATE DATABASE không chạy được trong transaction. DB core do entrypoint
-- tạo qua POSTGRES_DB; DB OMS tạo thêm ở đây cho volume mới.
SELECT 'CREATE DATABASE ordertower_core OWNER ordertower_app'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'ordertower_core')
\gexec
SELECT 'CREATE DATABASE ordertower_oms OWNER ordertower_app'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'ordertower_oms')
\gexec
SQL

# PostGIS là extension không trusted; chỉ superuser tạo được. Tạo sẵn ở cả
# hai DB để migration (role app) chỉ thêm cột/trigger/index.
psql --set ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname ordertower_core <<'SQL'
CREATE EXTENSION IF NOT EXISTS postgis;
SQL
psql --set ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname ordertower_oms <<'SQL'
CREATE EXTENSION IF NOT EXISTS postgis;
SQL

psql --set ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<'SQL'
BEGIN;
-- Tách quyền truy cập: OMS không được CONNECT vào database core.
REVOKE ALL ON DATABASE ordertower_core FROM PUBLIC;
GRANT CONNECT, TEMPORARY, CREATE ON DATABASE ordertower_core TO ordertower_app;
REVOKE CONNECT ON DATABASE ordertower_core FROM ordertower_oms;
REVOKE ALL ON DATABASE ordertower_oms FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE ordertower_oms TO ordertower_app;
GRANT CONNECT, TEMPORARY ON DATABASE ordertower_oms TO ordertower_oms;
GRANT CONNECT ON DATABASE ordertower_core, ordertower_oms TO ordertower_read;
REVOKE CONNECT ON DATABASE keycloak FROM PUBLIC;
GRANT CONNECT ON DATABASE keycloak TO keycloak;
COMMIT;

\connect ordertower_core
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO ordertower_app;
SELECT (EXISTS (
  SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'core' AND c.relkind = 'r'
))::text AS has_core \gset
\if :has_core
\echo 'Schema core đã có bảng; bỏ qua baseline.'
\else
\i /docker-entrypoint-initdb.d/baseline/core.sql
\endif
RESET ROLE;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_namespace WHERE nspname = 'core') THEN
    EXECUTE 'GRANT USAGE, CREATE ON SCHEMA core TO ordertower_app';
  END IF;
END
$$;

\connect ordertower_oms
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO ordertower_app;
SELECT (EXISTS (
  SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'oms' AND c.relkind = 'r'
))::text AS has_oms \gset
\if :has_oms
\echo 'Schema oms đã có bảng; bỏ qua baseline.'
\else
\i /docker-entrypoint-initdb.d/baseline/oms.sql
\endif
RESET ROLE;
-- OMS chỉ dùng schema oms + public để đặt search_path; không có quyền DDL.
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_namespace WHERE nspname = 'oms') THEN
    EXECUTE 'REVOKE ALL ON SCHEMA public FROM ordertower_oms';
    EXECUTE 'GRANT USAGE ON SCHEMA public, oms TO ordertower_oms';
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ordertower_oms';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA oms TO ordertower_oms';
    EXECUTE 'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA oms TO ordertower_oms';
    EXECUTE 'GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA oms TO ordertower_oms';
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE ordertower_app IN SCHEMA oms GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ordertower_oms';
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE ordertower_app IN SCHEMA oms GRANT USAGE, SELECT ON SEQUENCES TO ordertower_oms';
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE ordertower_app IN SCHEMA oms GRANT EXECUTE ON FUNCTIONS TO ordertower_oms';
  END IF;
END
$$;
SQL
