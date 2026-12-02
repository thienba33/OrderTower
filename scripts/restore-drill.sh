#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Restore drill không downtime: dump core/oms, restore vào DB tạm, so số dòng,
# rồi xóa DB tạm. Không đụng DB đang chạy và không dừng API.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

POSTGRES_USER="${POSTGRES_USER:-ordertower}"
TMP_DIR="$(mktemp -d)"
failures=0

cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

pass() { printf '  OK   %s\n' "$1"; }
fail() { printf '  FAIL %s\n' "$1" >&2; failures=$((failures + 1)); }

psql_db() {
  local db="$1"
  shift
  docker compose exec -T postgres psql -U "$POSTGRES_USER" -d "$db" "$@"
}

drill() {
  local db="$1"
  local schema="$2"
  local table="$3"
  local temp="${db}_restore_drill"
  local file="$TMP_DIR/$db.dump"

  echo "Restore drill $db..."
  docker compose exec -T postgres \
    pg_dump --username "$POSTGRES_USER" --dbname "$db" --format=custom \
    >"$file"

  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$file" >"$file.sha256"
  else
    shasum -a 256 "$file" >"$file.sha256"
  fi
  if docker compose exec -T postgres pg_restore --list <"$file" >/dev/null; then
    pass "$db: pg_restore đọc được dump"
  else
    fail "$db: dump không hợp lệ"
    return
  fi

  psql_db postgres -v ON_ERROR_STOP=1 \
    -c "DROP DATABASE IF EXISTS $temp;" \
    -c "CREATE DATABASE $temp;" >/dev/null

  if docker compose exec -T postgres \
    pg_restore --username "$POSTGRES_USER" --dbname "$temp" \
    --no-owner --no-acl <"$file"; then
    pass "$db: restore vào $temp"
  else
    fail "$db: restore lỗi"
    psql_db postgres -c "DROP DATABASE IF EXISTS $temp;" >/dev/null || true
    return
  fi

  local source_count restored_count
  source_count="$(psql_db "$db" -Atc "SELECT count(*) FROM $schema.$table")"
  restored_count="$(psql_db "$temp" -Atc "SELECT count(*) FROM $schema.$table")"
  if [ "$source_count" = "$restored_count" ]; then
    pass "$db: $schema.$table khớp ($source_count dòng)"
  else
    fail "$db: $schema.$table lệch (nguồn $source_count, restore $restored_count)"
  fi

  psql_db postgres -c "DROP DATABASE IF EXISTS $temp;" >/dev/null
  pass "$db: đã xóa DB tạm"
}

drill ordertower_core core audit_log
drill ordertower_oms oms orders

printf '\n'
if [ "$failures" -ne 0 ]; then
  printf 'KẾT QUẢ: %s kiểm tra restore drill lỗi.\n' "$failures" >&2
  exit 1
fi
printf 'KẾT QUẢ: restore drill đạt; không ảnh hưởng DB đang chạy.\n'
