#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Reset MFA của demo.admin/demo.manager về trạng thái "cấu hình QR lần đầu".
# Dùng khi realm live đã có OTP credential seed từ bản cũ: xoá credential OTP
# và gán required action CONFIGURE_TOTP để lần đăng nhập kế tiếp hiện QR.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

read_env() {
  local key="$1" fallback="$2"
  if [ -f .env ]; then
    local value
    value="$(grep -E "^${key}=" .env | tail -n 1 | cut -d= -f2- | tr -d '\r')"
    if [ -n "$value" ]; then
      printf '%s' "$value"
      return
    fi
  fi
  printf '%s' "$fallback"
}

REALM="$(read_env KEYCLOAK_REALM ordertower)"
ADMIN_USER="$(read_env KEYCLOAK_ADMIN_USERNAME admin)"
ADMIN_PASS="$(read_env KEYCLOAK_ADMIN_PASSWORD '')"
if [ -z "$ADMIN_PASS" ]; then
  printf 'Thiếu KEYCLOAK_ADMIN_PASSWORD trong .env\n' >&2
  exit 1
fi

kcadm() {
  # MSYS_NO_PATHCONV tránh Git Bash Windows đổi /opt/... thành C:/...
  MSYS_NO_PATHCONV=1 docker compose exec -T keycloak \
    /opt/keycloak/bin/kcadm.sh "$@"
}

kcadm config credentials \
  --server http://localhost:8080 \
  --realm master \
  --user "$ADMIN_USER" \
  --password "$ADMIN_PASS" >/dev/null

for username in demo.admin demo.manager; do
  uid="$(kcadm get users -r "$REALM" -q "username=$username" --fields id --format csv --noquotes | tail -n 1)"
  if [ -z "$uid" ] || [ "$uid" = "id" ]; then
    printf 'Bỏ qua %s: không tìm thấy user\n' "$username"
    continue
  fi

  credentials="$(kcadm get "users/$uid/credentials" -r "$REALM" --fields id,type --format csv --noquotes || true)"
  while IFS=, read -r credential_id credential_type; do
    if [ "$credential_type" = "otp" ] && [ -n "$credential_id" ]; then
      kcadm delete "users/$uid/credentials/$credential_id" -r "$REALM" >/dev/null
      printf 'Đã xoá OTP credential của %s\n' "$username"
    fi
  done <<< "$credentials"

  kcadm update "users/$uid" -r "$REALM" \
    -s 'requiredActions=["CONFIGURE_TOTP","CONFIGURE_RECOVERY_AUTHN_CODES"]' >/dev/null
  printf 'Đã gán CONFIGURE_TOTP + CONFIGURE_RECOVERY_AUTHN_CODES cho %s\n' "$username"
done

printf '\nXong. Đăng nhập demo.admin/demo.manager sẽ hiện màn QR cấu hình OTP.\n'
