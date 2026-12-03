#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Tách database chung `ordertower` thành `ordertower_core` + `ordertower_oms`.
#
# Dùng cho volume PostgreSQL đã có dữ liệu (migration 001-039). Script dừng
# API, dump riêng schema core/oms, restore vào hai database vật lý, sao chép
# schema_migrations và thu hồi quyền truy cập chéo. Database cũ được giữ
# nguyên làm bản backup tại chỗ.
#
# Dùng: SPLIT_YES=1 ./scripts/split-databases.sh
# Env: SOURCE_DB (mặc định ordertower), CORE_DB, OMS_DB, POSTGRES_USER.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

SOURCE_DB="${SOURCE_DB:-ordertower}"
CORE_DB="${CORE_DB:-ordertower_core}"
OMS_DB="${OMS_DB:-ordertower_oms}"
POSTGRES_USER="${POSTGRES_USER:-ordertower}"

if [ "${SPLIT_YES:-}" != "1" ]; then
  echo "Từ chối tách database vì chưa đặt SPLIT_YES=1." >&2
  echo "Lệnh đúng: SPLIT_YES=1 $0" >&2
  exit 1
fi

psql_admin() {
  docker compose exec -T postgres \
    psql --username "$POSTGRES_USER" --dbname postgres -v ON_ERROR_STOP=1 "$@"
}

psql_db() {
  local db="$1"
  shift
  docker compose exec -T postgres \
    psql --username "$POSTGRES_USER" --dbname "$db" -v ON_ERROR_STOP=1 "$@"
}

dump_db() {
  local db="$1"
  shift
  docker compose exec -T postgres \
    pg_dump --username "$POSTGRES_USER" --dbname "$db" \
    --no-owner --no-privileges "$@"
}

TMP_DIR="$(mktemp -d)"
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

echo "Dừng API để dump nhất quán..."
docker compose stop core-api oms-api >/dev/null

echo "Tạo database đích nếu chưa có..."
if [ "${SPLIT_FORCE:-}" = "1" ]; then
  psql_admin -c "DROP DATABASE IF EXISTS $CORE_DB WITH (FORCE)"
  psql_admin -c "DROP DATABASE IF EXISTS $OMS_DB WITH (FORCE)"
fi
psql_admin <<SQL
SELECT 'CREATE DATABASE $CORE_DB OWNER ordertower_app'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '$CORE_DB')
\gexec
SELECT 'CREATE DATABASE $OMS_DB OWNER ordertower_app'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '$OMS_DB')
\gexec
SQL

for db in "$CORE_DB" "$OMS_DB"; do
  existing="$(psql_db "$db" -Atc \
    "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE c.relkind='r' AND n.nspname IN ('core','oms')")"
  if [ "$existing" != "0" ] && [ "${SPLIT_FORCE:-}" != "1" ]; then
    echo "Database $db đã có bảng nghiệp vụ; đặt SPLIT_FORCE=1 nếu muốn ghi đè." >&2
    exit 1
  fi
done

echo "Dump schema + data core/oms và schema_migrations..."
dump_db "$SOURCE_DB" --schema=core --schema-only > "$TMP_DIR/core-schema.sql"
dump_db "$SOURCE_DB" --schema=core --data-only --disable-triggers > "$TMP_DIR/core-data.sql"
dump_db "$SOURCE_DB" --schema=oms --schema-only > "$TMP_DIR/oms-schema.sql"
dump_db "$SOURCE_DB" --schema=oms --data-only --disable-triggers > "$TMP_DIR/oms-data.sql"
dump_db "$SOURCE_DB" --table=public.schema_migrations > "$TMP_DIR/migrations.sql"

# Schema do role app sở hữu; data load bằng role admin để DISABLE TRIGGER ALL
# không ghi đè tenant_id của dữ liệu cũ.
{
  echo "SET ROLE ordertower_app;"
  cat "$TMP_DIR/core-schema.sql"
} > "$TMP_DIR/core-schema-load.sql"
{
  echo "SET ROLE ordertower_app;"
  cat "$TMP_DIR/oms-schema.sql"
} > "$TMP_DIR/oms-schema-load.sql"
{
  echo "SET ROLE ordertower_app;"
  cat "$TMP_DIR/migrations.sql"
} > "$TMP_DIR/migrations-load.sql"

echo "Chuẩn bị public cho role app..."
psql_db "$CORE_DB" -c "GRANT USAGE, CREATE ON SCHEMA public TO ordertower_app"
psql_db "$OMS_DB" -c "GRANT USAGE, CREATE ON SCHEMA public TO ordertower_app"

echo "Restore core..."
docker compose exec -T postgres psql --username "$POSTGRES_USER" \
  --dbname "$CORE_DB" -v ON_ERROR_STOP=1 < "$TMP_DIR/core-schema-load.sql" >/dev/null
docker compose exec -T postgres psql --username "$POSTGRES_USER" \
  --dbname "$CORE_DB" -v ON_ERROR_STOP=1 < "$TMP_DIR/core-data.sql" >/dev/null

echo "Restore OMS (tạo hàm core tạm để trigger cũ load được)..."
psql_db "$OMS_DB" <<'SQL'
SET ROLE ordertower_app;
CREATE SCHEMA IF NOT EXISTS core;
CREATE OR REPLACE FUNCTION core.ordertower_set_tenant_id()
RETURNS trigger AS $$
BEGIN
  NEW.tenant_id := COALESCE(NULLIF(current_setting('app.tenant_id', true), ''), 'default');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
SQL
docker compose exec -T postgres psql --username "$POSTGRES_USER" \
  --dbname "$OMS_DB" -v ON_ERROR_STOP=1 < "$TMP_DIR/oms-schema-load.sql" >/dev/null
psql_db "$OMS_DB" <<'SQL'
SET ROLE ordertower_app;
-- Chuyển trigger sang hàm trong schema oms rồi bỏ schema core tạm.
CREATE OR REPLACE FUNCTION oms.ordertower_set_tenant_id()
RETURNS trigger AS $$
BEGIN
  NEW.tenant_id := COALESCE(NULLIF(current_setting('app.tenant_id', true), ''), 'default');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'oms'
       AND c.relkind = 'r'
       AND EXISTS (
         SELECT 1 FROM pg_trigger t
          WHERE t.tgrelid = c.oid
            AND t.tgname = 'trg_tenant_id'
       )
  LOOP
    EXECUTE format('DROP TRIGGER trg_tenant_id ON oms.%I', r.relname);
    EXECUTE format(
      'CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.%I ' ||
      'FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id()',
      r.relname
    );
  END LOOP;
END
$$;

DROP SCHEMA core CASCADE;
SQL

docker compose exec -T postgres psql --username "$POSTGRES_USER" \
  --dbname "$OMS_DB" -v ON_ERROR_STOP=1 < "$TMP_DIR/oms-data.sql" >/dev/null

echo "Sao chép schema_migrations..."
docker compose exec -T postgres psql --username "$POSTGRES_USER" \
  --dbname "$CORE_DB" -v ON_ERROR_STOP=1 < "$TMP_DIR/migrations-load.sql" >/dev/null
docker compose exec -T postgres psql --username "$POSTGRES_USER" \
  --dbname "$OMS_DB" -v ON_ERROR_STOP=1 < "$TMP_DIR/migrations-load.sql" >/dev/null
psql_db "$CORE_DB" -c "RESET ROLE" >/dev/null
psql_db "$OMS_DB" -c "RESET ROLE" >/dev/null

echo "Thu hồi quyền chéo và cấp quyền DML cho OMS..."
psql_admin <<SQL
BEGIN;
REVOKE ALL ON DATABASE $CORE_DB FROM PUBLIC;
GRANT CONNECT, TEMPORARY, CREATE ON DATABASE $CORE_DB TO ordertower_app;
REVOKE CONNECT ON DATABASE $CORE_DB FROM ordertower_oms;
REVOKE ALL ON DATABASE $SOURCE_DB FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE $SOURCE_DB TO ordertower_app;
REVOKE CONNECT ON DATABASE $SOURCE_DB FROM ordertower_oms;
REVOKE ALL ON DATABASE $OMS_DB FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE $OMS_DB TO ordertower_app;
GRANT CONNECT, TEMPORARY ON DATABASE $OMS_DB TO ordertower_oms;
COMMIT;
SQL
psql_db "$OMS_DB" <<'SQL'
REVOKE ALL ON SCHEMA public FROM ordertower_oms;
GRANT USAGE ON SCHEMA public, oms TO ordertower_oms;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ordertower_oms;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA oms TO ordertower_oms;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA oms TO ordertower_oms;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA oms TO ordertower_oms;
ALTER DEFAULT PRIVILEGES FOR ROLE ordertower_app IN SCHEMA oms
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ordertower_oms;
ALTER DEFAULT PRIVILEGES FOR ROLE ordertower_app IN SCHEMA oms
  GRANT USAGE, SELECT ON SEQUENCES TO ordertower_oms;
ALTER DEFAULT PRIVILEGES FOR ROLE ordertower_app IN SCHEMA oms
  GRANT EXECUTE ON FUNCTIONS TO ordertower_oms;
SQL

echo "Xong. Database cũ $SOURCE_DB vẫn giữ nguyên."
echo "Cập nhật .env: DATABASE_URL -> $CORE_DB, OMS_DATABASE_URL -> $OMS_DB."
echo "Sau đó chạy: docker compose up -d --build"
