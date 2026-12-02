#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Smoke TLS/mTLS cho overlay compose.tls.yaml. Chạy sau:
#   make tls-up
#   make tls-smoke
# Kiểm tra được thực hiện từ trong container để tránh khác biệt curl/schannel
# trên Windows; cert nội bộ nằm ở /certs trong core-api/oms-api.
set -euo pipefail

cd "$(dirname "$0")/.."
CERT_DIR="${CERT_DIR:-infra/tls/certs}"
CA="$CERT_DIR/ca.crt"
CLIENT_CERT="$CERT_DIR/client.crt"
CLIENT_KEY="$CERT_DIR/client.key"
COMPOSE=(docker compose -f compose.yaml -f compose.tls.yaml)
failures=0

pass() { printf '  OK   %s\n' "$1"; }
fail() { printf '  FAIL %s\n' "$1" >&2; failures=$((failures + 1)); }

exec_in() {
  local service="$1"
  shift
  "${COMPOSE[@]}" exec -T "$service" "$@"
}

status_in() {
  local service="$1"
  shift
  exec_in "$service" sh -c \
    "curl -sS -o /dev/null -w '%{http_code}' --max-time 8 $* 2>/dev/null || true"
}

printf 'OrderTower TLS/mTLS smoke\n'
printf '  Gateway TLS: https://apisix:9443 (từ core-api)\n'
printf '  Core mTLS:   https://127.0.0.1:3001\n'
printf '  OpenBao TLS: https://openbao:8200\n\n'

if [ ! -f "$CA" ] || [ ! -f "$CLIENT_CERT" ] || [ ! -f "$CLIENT_KEY" ]; then
  printf 'Thiếu cert trong %s; chạy make tls-certs trước.\n' "$CERT_DIR" >&2
  exit 1
fi

code="$(status_in core-api "--cacert /certs/ca.crt https://apisix:9443/api/health")"
[ "$code" = "200" ] && pass "APISIX HTTPS health" || fail "APISIX HTTPS health: $code"

body="$(exec_in core-api sh -c \
  'curl -fsS --max-time 10 --cacert /certs/ca.crt https://apisix:9443/api/openapi.json' \
  2>/dev/null || true)"
printf '%s' "$body" | grep -q '"openapi"' \
  && pass "APISIX HTTPS OpenAPI" || fail "APISIX HTTPS OpenAPI"

code="$(status_in core-api "--cacert /certs/ca.crt --cert /certs/client.crt --key /certs/client.key https://127.0.0.1:3001/api/health")"
[ "$code" = "200" ] && pass "core-api HTTPS + client cert" || fail "core-api HTTPS + client cert: $code"

code="$(status_in core-api "--cacert /certs/ca.crt https://127.0.0.1:3001/api/health")"
[ "$code" != "200" ] && pass "core-api từ chối client không có cert ($code)" \
  || fail "core-api vẫn nhận client không có cert"

code="$(status_in oms-api "--cacert /certs/ca.crt --cert /certs/client.crt --key /certs/client.key https://127.0.0.1:3002/api/health")"
[ "$code" = "200" ] && pass "oms-api HTTPS + client cert" || fail "oms-api HTTPS + client cert: $code"

health="$(exec_in core-api sh -c \
  'curl -fsS --max-time 10 --cacert /certs/ca.crt https://openbao:8200/v1/sys/health' \
  2>/dev/null || true)"
if printf '%s' "$health" | grep -q '"initialized":true' &&
  printf '%s' "$health" | grep -q '"sealed":false'; then
  pass "OpenBao HTTPS initialized + unsealed"
else
  fail "OpenBao HTTPS health: $health"
fi

login="$(exec_in core-api sh -c '
  role="$(cat /bao/approle/role-id)"
  secret="$(cat /bao/approle/secret-id)"
  curl -fsS --max-time 10 --cacert /certs/ca.crt -X POST \
    -d "{\"role_id\":\"${role}\",\"secret_id\":\"${secret}\"}" \
    https://openbao:8200/v1/auth/approle/login
' 2>/dev/null || true)"
printf '%s' "$login" | grep -q '"client_token"' \
  && pass "OpenBao AppRole login" || fail "OpenBao AppRole login"

code="$(status_in core-api "--cacert /certs/ca.crt https://apisix:9443/api/orders")"
[ "$code" = "401" ] && pass "API qua APISIX HTTPS trả 401 khi thiếu token" \
  || fail "API qua APISIX HTTPS thiếu token: $code"

printf '\n'
if [ "$failures" -ne 0 ]; then
  printf 'KẾT QUẢ: %s kiểm tra TLS lỗi.\n' "$failures" >&2
  exit 1
fi
printf 'KẾT QUẢ: tất cả kiểm tra TLS/mTLS đều đạt.\n'
