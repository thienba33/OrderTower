#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Ghép apisix.yaml với SSL object từ cert dev. File sinh ra chứa private key
# nên đã nằm trong .gitignore; chỉ dùng cho local TLS overlay.
set -euo pipefail

base="${1:-infra/apisix/apisix.yaml}"
out="${2:-infra/apisix/apisix.tls.yaml}"
cert="${3:-infra/tls/certs/apisix.crt}"
key="${4:-infra/tls/certs/apisix.key}"

for file in "$base" "$cert" "$key"; do
  if [ ! -f "$file" ]; then
    printf 'Thiếu file %s; chạy make tls-certs trước.\n' "$file" >&2
    exit 1
  fi
done

awk '/^#END$/{exit} {print}' "$base" >"$out"
{
  printf 'ssls:\n'
  printf '  - id: ordertower-tls\n'
  printf '    snis:\n'
  printf '      - localhost\n'
  printf '      - apisix\n'
  printf '      - ordertower.local\n'
  printf '    cert: |\n'
  sed 's/^/      /' "$cert"
  printf '    key: |\n'
  sed 's/^/      /' "$key"
  printf '#END\n'
} >>"$out"

echo "Đã tạo $out"
