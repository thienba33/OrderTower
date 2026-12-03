#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# Khởi tạo OpenBao production-like: operator init/unseal lần đầu, KV v2,
# policy, AppRole, audit file và seed secret. Chỉ dùng cho local TLS demo;
# production thật cần Shamir/recovery key tách người giữ, AppRole secret ID
# xoay vòng và root token bị thu hồi sau bootstrap.
set -eu

export BAO_ADDR="${BAO_ADDR:-https://openbao:8200}"
export BAO_CACERT="${BAO_CACERT:-/bao/tls/ca.crt}"
state_dir="${BAO_STATE_DIR:-/bao/data}"
init_file="${state_dir}/init.txt"
approle_dir="${BAO_APPROLE_DIR:-/bao/approle}"

echo "Chờ OpenBao sẵn sàng..."
while :; do
  bao status >/dev/null 2>&1 && break
  code=$?
  [ "$code" -eq 2 ] && break
  sleep 1
done

if [ ! -f "$init_file" ]; then
  echo "Khởi tạo OpenBao lần đầu..."
  bao operator init -key-shares=1 -key-threshold=1 >"$init_file"
  chmod 600 "$init_file"
fi

unseal_key="$(sed -n 's/^Unseal Key 1: //p' "$init_file" | head -n 1)"
root_token="$(sed -n 's/^Initial Root Token: //p' "$init_file" | head -n 1)"
if [ -z "$unseal_key" ] || [ -z "$root_token" ]; then
  echo "Không đọc được unseal key/root token từ $init_file" >&2
  exit 1
fi

if bao status 2>&1 | grep -q '^Sealed[[:space:]]*true'; then
  bao operator unseal "$unseal_key" >/dev/null
fi
export BAO_TOKEN="$root_token"

if ! bao secrets list 2>/dev/null | grep -q '^secret/'; then
  bao secrets enable -path=secret kv-v2
fi
bao policy write ordertower-api /bao/config/policy.hcl >/dev/null

if ! bao auth list 2>/dev/null | grep -q '^approle/'; then
  bao auth enable approle
fi
bao write auth/approle/role/ordertower-api \
  token_policies=ordertower-api token_ttl=1h token_max_ttl=4h \
  secret_id_ttl=0 >/dev/null
role_id="$(bao read -field=role_id auth/approle/role/ordertower-api/role-id)"
secret_id="$(bao write -f -field=secret_id auth/approle/role/ordertower-api/secret-id)"
mkdir -p "$approle_dir"
printf '%s' "$role_id" >"$approle_dir/role-id"
printf '%s' "$secret_id" >"$approle_dir/secret-id"
# API chạy user `node`; production thật dùng CSI/secret mount thay vì chmod 644.
chmod 644 "$approle_dir/role-id" "$approle_dir/secret-id"

bao kv put secret/ordertower \
  database_url="${DATABASE_URL:?DATABASE_URL is required}" \
  s3_access_key="${S3_ACCESS_KEY:?S3_ACCESS_KEY is required}" \
  s3_secret_key="${S3_SECRET_KEY:?S3_SECRET_KEY is required}" \
  keycloak_admin_username="${KEYCLOAK_ADMIN_USERNAME:-admin}" \
  keycloak_admin_password="${KEYCLOAK_ADMIN_PASSWORD:?KEYCLOAK_ADMIN_PASSWORD is required}" \
  order_demo_password="${ORDERTOWER_DEMO_PASSWORD:?ORDERTOWER_DEMO_PASSWORD is required}" \
  >/dev/null

echo "OpenBao đã sẵn sàng: KV secret/ordertower + AppRole ordertower-api."
