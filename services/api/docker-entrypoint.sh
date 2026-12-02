#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# Đọc secret từ OpenBao trước khi chạy API. Hỗ trợ token (dev) hoặc AppRole
# (production) + TLS CA/client cert; không cấu hình thì fallback env.
set -eu

if [ "${OPENBAO_ENABLED:-0}" = "1" ]; then
  openbao_addr="${OPENBAO_ADDR:-http://openbao:8200}"
  secret_path="${OPENBAO_SECRET_PATH:-secret/data/ordertower}"
  curl_args="--silent --show-error --fail"
  if [ -n "${OPENBAO_CACERT:-}" ]; then
    curl_args="$curl_args --cacert ${OPENBAO_CACERT}"
  fi
  if [ -n "${OPENBAO_CLIENT_CERT:-}" ] && [ -n "${OPENBAO_CLIENT_KEY:-}" ]; then
    curl_args="$curl_args --cert ${OPENBAO_CLIENT_CERT} --key ${OPENBAO_CLIENT_KEY}"
  fi
  if [ "${OPENBAO_SKIP_VERIFY:-0}" = "1" ]; then
    curl_args="$curl_args --insecure"
  fi

  openbao_token="${OPENBAO_TOKEN:-}"
  if [ -z "$openbao_token" ] &&
     [ -n "${OPENBAO_ROLE_ID_FILE:-}" ] &&
     [ -r "${OPENBAO_ROLE_ID_FILE}" ] &&
     [ -n "${OPENBAO_SECRET_ID_FILE:-}" ] &&
     [ -r "${OPENBAO_SECRET_ID_FILE}" ]; then
    role_id="$(cat "$OPENBAO_ROLE_ID_FILE")"
    secret_id="$(cat "$OPENBAO_SECRET_ID_FILE")"
    login_payload="$(printf '{"role_id":"%s","secret_id":"%s"}' "$role_id" "$secret_id")"
    if login_response="$(curl $curl_args -X POST -d "$login_payload" \
      "${openbao_addr}/v1/auth/approle/login")"; then
      openbao_token="$(printf '%s' "$login_response" | jq -r '.auth.client_token // empty')"
    fi
  fi

  if [ -z "$openbao_token" ]; then
    printf '%s\n' '{"level":"error","msg":"openbao.token.missing"}'
    if [ "${OPENBAO_REQUIRED:-0}" = "1" ]; then
      exit 1
    fi
  elif response="$(curl $curl_args -H "X-Vault-Token: ${openbao_token}" "${openbao_addr}/v1/${secret_path}")"; then
    value() {
      printf '%s' "$response" | jq -r ".data.data.${1} // empty"
    }
    database_url="$(value database_url)"
    s3_access_key="$(value s3_access_key)"
    s3_secret_key="$(value s3_secret_key)"

    [ -n "$database_url" ] && export DATABASE_URL="$database_url"
    [ -n "$s3_access_key" ] && export S3_ACCESS_KEY="$s3_access_key"
    [ -n "$s3_secret_key" ] && export S3_SECRET_KEY="$s3_secret_key"

    printf '%s\n' '{"level":"info","msg":"openbao.secrets.loaded","path":"'"${secret_path}"'"}'
  else
    printf '%s\n' '{"level":"error","msg":"openbao.secrets.failed"}'
    if [ "${OPENBAO_REQUIRED:-0}" = "1" ]; then
      exit 1
    fi
  fi
fi

exec "$@"
