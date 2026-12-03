#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Gán client role `dispatcher` cho service account của client ordertower-service.
# Realm import tạo client/service account nhưng Keycloak không tự gán client role
# từ file realm; chạy script này một lần sau khi stack lên (idempotent).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

docker compose exec -T keycloak bash -c '
  set -e
  /opt/keycloak/bin/kcadm.sh config credentials \
    --server http://localhost:8080 \
    --realm master \
    --user "$KC_BOOTSTRAP_ADMIN_USERNAME" \
    --password "$KC_BOOTSTRAP_ADMIN_PASSWORD" >/dev/null
  /opt/keycloak/bin/kcadm.sh add-roles \
    -r ordertower \
    --uusername service-account-ordertower-service \
    --cclientid ordertower-web \
    --rolename dispatcher || true
  /opt/keycloak/bin/kcadm.sh add-roles \
    -r ordertower \
    --uusername service-account-ordertower-service \
    --cclientid realm-management \
    --rolename view-users || true
  /opt/keycloak/bin/kcadm.sh add-roles \
    -r ordertower \
    --uusername service-account-ordertower-service \
    --cclientid realm-management \
    --rolename query-users || true
  /opt/keycloak/bin/kcadm.sh add-roles \
    -r ordertower \
    --uusername service-account-ordertower-service \
    --cclientid realm-management \
    --rolename manage-users || true
  client_id="$(/opt/keycloak/bin/kcadm.sh get clients \
    -r ordertower \
    -q clientId=ordertower-service \
    --fields id \
    --format csv | tail -n 1 | tr -d "\"")"
  if [ -n "$client_id" ]; then
    /opt/keycloak/bin/kcadm.sh update "clients/$client_id" \
      -r ordertower \
      -s "attributes={\"standard.token.exchange.enabled\":\"true\"}"
  fi
'
echo "Đã gán role dispatcher cho service-account-ordertower-service."
