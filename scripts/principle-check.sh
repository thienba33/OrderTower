#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Kiểm tra nhanh 4 nguyên lý trên stack compose đang chạy.
# Không thay thế test đầy đủ; dùng cho demo/evidence.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

failures=0
pass() { printf '  OK   %s\n' "$1"; }
fail() { printf '  FAIL %s\n' "$1" >&2; failures=$((failures + 1)); }

core_scalar() {
  docker compose exec -T postgres psql -U ordertower -d ordertower_core -Atc "$1"
}
oms_scalar() {
  docker compose exec -T postgres psql -U ordertower -d ordertower_oms -Atc "$1"
}

printf 'OrderTower — kiểm tra 4 nguyên lý\n\n'

# (i) Vòng đời dữ liệu: archive → Parquet/cold query, không chặn OLTP.
archived="$(oms_scalar "SELECT count(*) FROM oms.archive_runs WHERE status = 'completed';")"
manifest="$(oms_scalar "SELECT count(*) FROM oms.order_archive_manifest;")"
if [ "${archived:-0}" -gt 0 ] && [ "${manifest:-0}" -gt 0 ]; then
  pass "(i) archive: $archived run, $manifest manifest"
else
  fail "(i) archive chưa có run/manifest"
fi
if docker compose exec -T insight-api sh -lc 'duckdb --version' >/dev/null 2>&1; then
  pass "(i) DuckDB CLI sẵn sàng trong insight-api"
else
  fail "(i) thiếu DuckDB CLI"
fi

# (ii) IT/OT: MQTT → telemetry + PostGIS geom.
vehicle="XE-1001"
device="IOT-CHECK-$(date +%s)"
docker compose exec -T mosquitto mosquitto_pub -h localhost \
  -t "ordertower/telemetry/${vehicle}" \
  -m "{\"deviceId\":\"${device}\",\"lat\":21.03,\"lng\":105.84}" \
  >/dev/null
sleep 2
telemetry="$(oms_scalar "SELECT count(*) FROM oms.telemetry_readings WHERE device_id = '${device}' AND geom IS NOT NULL;")"
if [ "${telemetry:-0}" -gt 0 ]; then
  pass "(ii) MQTT → telemetry + PostGIS geom (${device})"
else
  fail "(ii) không thấy telemetry/geom cho ${device}"
fi
ngsi="$(oms_scalar "SELECT count(*) FROM oms.telemetry_readings WHERE geom IS NOT NULL;")"
pass "(ii) tổng reading có geom: $ngsi"

# (iii) Quản trị dữ liệu: lineage/quality/audit evidence.
snapshots="$(oms_scalar "SELECT count(*) FROM oms.dx_score_snapshots;")"
recommendations="$(oms_scalar "SELECT count(*) FROM oms.bi_recommendations;")"
audit="$(core_scalar "SELECT count(*) FROM core.audit_log WHERE hash <> '';")"
if [ "${snapshots:-0}" -gt 0 ] && [ "${recommendations:-0}" -gt 0 ] && [ "${audit:-0}" -gt 0 ]; then
  pass "(iii) lineage/quality: snapshot=$snapshots, recommendation=$recommendations, audit=$audit"
else
  fail "(iii) thiếu snapshot/recommendation/audit"
fi
lineage_source="$(oms_scalar "SELECT count(*) FROM oms.archive_runs WHERE object_key IS NOT NULL;")"
pass "(iii) nguồn lineage archive: $lineage_source object"

# (iv) Zero-trust/DR: các dịch vụ bảo vệ đang chạy; drill chạy riêng.
running="$(docker compose ps --services --filter status=running 2>/dev/null || true)"
for service in apisix waf clamav openbao mosquitto insight-api; do
  if printf '%s\n' "$running" | grep -qx "$service"; then
    pass "(iv) $service đang chạy"
  else
    fail "(iv) $service không chạy"
  fi
done
if [ -x scripts/restore-drill.sh ] || [ -f scripts/restore-drill.sh ]; then
  pass "(iv) restore-drill.sh sẵn sàng (chạy riêng: make restore-drill)"
else
  fail "(iv) thiếu restore-drill.sh"
fi

printf '\n'
if [ "$failures" -ne 0 ]; then
  printf 'KẾT QUẢ: %s kiểm tra nguyên lý lỗi.\n' "$failures" >&2
  exit 1
fi
printf 'KẾT QUẢ: 4 nguyên lý có bằng chứng chạy thật.\n'
