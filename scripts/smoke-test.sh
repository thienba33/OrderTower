#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Smoke test sau khi `docker compose up`: kiểm tra API, gateway, Keycloak,
# web và các route công khai/protected quan trọng. Không cần token.
# Dùng: ./scripts/smoke-test.sh
# Env: API_DIRECT, OMS_DIRECT, GATEWAY, WEB, WAIT_SECONDS,
#      SMOKE_ORDER_ID, SMOKE_PHONE, SMOKE_SKIP_DIRECT (1 = bỏ check HTTP trực
#      tiếp khi API chạy HTTPS/mTLS, dùng scripts/smoke-tls.sh để check TLS),
#      WORKSPACE (app workspace riêng, mặc định http://127.0.0.1:3006),
#      OMS_WEB (app OMS UI riêng, mặc định http://127.0.0.1:3007),
#      INSIGHT_DIRECT (Tier 2 capability API, mặc định http://127.0.0.1:3008).
set -euo pipefail

API_DIRECT="${API_DIRECT:-http://127.0.0.1:3001}"
OMS_DIRECT="${OMS_DIRECT:-http://127.0.0.1:3003}"
POSTGREST_CORE="${POSTGREST_CORE:-http://127.0.0.1:3004}"
POSTGREST_OMS="${POSTGREST_OMS:-http://127.0.0.1:3005}"
GATEWAY="${GATEWAY:-http://127.0.0.1:9080}"
WEB="${WEB:-http://127.0.0.1:3000}"
WORKSPACE="${WORKSPACE:-http://127.0.0.1:3006}"
OMS_WEB="${OMS_WEB:-http://127.0.0.1:3007}"
INSIGHT_DIRECT="${INSIGHT_DIRECT:-http://127.0.0.1:3008}"
WAIT_SECONDS="${WAIT_SECONDS:-90}"
SMOKE_ORDER_ID="${SMOKE_ORDER_ID:-DH-1001}"
SMOKE_PHONE="${SMOKE_PHONE:-0901234501}"

failures=0

pass() {
  printf '  OK   %s\n' "$1"
}

fail() {
  printf '  FAIL %s\n' "$1" >&2
  failures=$((failures + 1))
}

wait_for_status() {
  local name="$1"
  local url="$2"
  local expected="$3"
  local deadline=$((SECONDS + WAIT_SECONDS))
  local code=""
  while :; do
    code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 5 "$url" 2>/dev/null || true)"
    if [ "$code" = "$expected" ]; then
      pass "$name ($code)"
      return 0
    fi
    if [ "$SECONDS" -ge "$deadline" ]; then
      fail "$name: mong đợi $expected, nhận ${code:-lỗi kết nối}"
      return 1
    fi
    sleep 2
  done
}

printf 'OrderTower smoke test\n'
printf '  Core API:   %s\n' "$API_DIRECT"
printf '  OMS API:    %s\n' "$OMS_DIRECT"
printf '  Gateway:    %s\n' "$GATEWAY"
printf '  Web:        %s\n' "$WEB"
printf '  Workspace:  %s\n\n' "$WORKSPACE"
printf '  OMS UI:     %s\n\n' "$OMS_WEB"

if [ "${SMOKE_SKIP_DIRECT:-0}" != "1" ]; then
  wait_for_status "Core API health trực tiếp" "$API_DIRECT/api/health" 200 || true
  wait_for_status "OMS API health trực tiếp" "$OMS_DIRECT/api/health" 200 || true
fi
wait_for_status "Core API health qua APISIX" "$GATEWAY/api/health" 200 || true
wait_for_status "Core OpenAPI công khai qua APISIX" "$GATEWAY/api/openapi.json" 200 || true
if [ "${SMOKE_SKIP_DIRECT:-0}" != "1" ]; then
  wait_for_status "OMS OpenAPI trực tiếp" "$OMS_DIRECT/api/oms/openapi.json" 200 || true
fi
wait_for_status "OMS OpenAPI qua APISIX" "$GATEWAY/api/oms/openapi.json" 200 || true
wait_for_status "PostgREST core OpenAPI" "$POSTGREST_CORE/" 200 || true
wait_for_status "PostgREST OMS OpenAPI" "$POSTGREST_OMS/" 200 || true
wait_for_status "PostgREST core qua APISIX thi?u token" "$GATEWAY/api/auto/core/workflow_summary" 401 || true
wait_for_status "PostgREST OMS qua APISIX thi?u token" "$GATEWAY/api/auto/oms/order_summary" 401 || true
wait_for_status "API bảo vệ trả 401 khi thiếu token" "$GATEWAY/api/orders" 401 || true
wait_for_status "Keycloak OIDC discovery" "$GATEWAY/realms/ordertower/.well-known/openid-configuration" 200 || true
wait_for_status "Web tracking" "$WEB/tracking" 200 || true
wait_for_status "Web workspace chuyển login khi chưa đăng nhập" "$WEB/workspace" 307 || true
wait_for_status "Web workspace my-work" "$WEB/workspace/my-work" 307 || true
wait_for_status "Web workspace documents" "$WEB/workspace/documents" 307 || true
wait_for_status "Web workspace catalog" "$WEB/workspace/catalog" 307 || true
wait_for_status "Web workspace notifications" "$WEB/workspace/notifications" 307 || true
wait_for_status "Web OMS orders" "$WEB/orders" 307 || true
wait_for_status "Workspace độc lập chuyển login" "$WORKSPACE/workspace" 307 || true
wait_for_status "Workspace auth login" "$WORKSPACE/api/auth/login" 307 || true
wait_for_status "OMS UI độc lập chuyển login" "$OMS_WEB/orders" 307 || true
wait_for_status "OMS UI auth login" "$OMS_WEB/api/auth/login" 307 || true
wait_for_status "Insight API health trực tiếp" "$INSIGHT_DIRECT/api/health" 200 || true

tracking_body="$(
  curl -sS --max-time 10 \
    "$GATEWAY/api/public/tracking?orderId=${SMOKE_ORDER_ID}&phone=${SMOKE_PHONE}" \
    2>/dev/null || true
)"
if printf '%s' "$tracking_body" | grep -q '"order"'; then
  pass "Public tracking trả đơn mẫu ${SMOKE_ORDER_ID}"
else
  fail "Public tracking không trả đơn mẫu ${SMOKE_ORDER_ID}"
fi
if printf '%s' "$tracking_body" | grep -q '"street"'; then
  fail "Public tracking còn trả street (PII)"
else
  pass "Public tracking không trả street"
fi
if printf '%s' "$tracking_body" | grep -q '"raw"'; then
  fail "Public tracking còn trả raw (PII)"
else
  pass "Public tracking không trả raw"
fi

openapi_body="$(
  curl -sS --max-time 10 "$GATEWAY/api/openapi.json" 2>/dev/null || true
)"
if printf '%s' "$openapi_body" | grep -q '"openapi"'; then
  pass "OpenAPI có trường openapi"
else
  fail "OpenAPI không đúng định dạng"
fi

postgrest_core_body="$(
  curl -sS --max-time 10 "$POSTGREST_CORE/workflow_summary?limit=1" 2>/dev/null || true
)"
if printf '%s' "$postgrest_core_body" | grep -q '^\[';
then
  pass "PostgREST core trả workflow_summary"
else
  fail "PostgREST core không trả workflow_summary"
fi
postgrest_oms_body="$(
  curl -sS --max-time 10 "$POSTGREST_OMS/order_summary?limit=1" 2>/dev/null || true
)"
if printf '%s' "$postgrest_oms_body" | grep -q '^\[';
then
  pass "PostgREST OMS trả order_summary"
else
  fail "PostgREST OMS không trả order_summary"
fi

printf '\n'
if [ "$failures" -ne 0 ]; then
  printf 'KẾT QUẢ: %s kiểm tra lỗi.\n' "$failures" >&2
  exit 1
fi
printf 'KẾT QUẢ: tất cả kiểm tra smoke đều đạt.\n'
