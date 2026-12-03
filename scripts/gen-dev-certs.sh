#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Sinh CA + cert dev cho TLS/mTLS nội bộ. Chỉ dùng local; production dùng
# CA/PKI thật (cert-manager, Vault PKI, OpenBao PKI).
set -euo pipefail

# Git Bash/MSYS tự đổi /CN=... thành đường dẫn Windows; tắt quy đổi.
export MSYS_NO_PATHCONV=1

out="${1:-infra/tls/certs}"
mkdir -p "$out"

if [ -f "$out/ca.crt" ] && [ -f "$out/apisix.crt" ]; then
  echo "Đã có cert trong $out, bỏ qua. Xóa thư mục nếu muốn tạo lại."
  exit 0
fi

echo "Tạo CA và cert trong $out..."
openssl genrsa -out "$out/ca.key" 4096 >/dev/null 2>&1
openssl req -x509 -new -nodes -sha256 -days 825 \
  -key "$out/ca.key" \
  -subj "/CN=OrderTower Dev CA" \
  -out "$out/ca.crt"

issue() {
  local name="$1"
  local cn="$2"
  local sans="$3"
  local eku="${4:-serverAuth,clientAuth}"
  openssl genrsa -out "$out/$name.key" 2048 >/dev/null 2>&1
  openssl req -new -sha256 -key "$out/$name.key" \
    -subj "/CN=$cn" -out "$out/$name.csr"
  cat >"$out/$name.ext" <<EOF
subjectAltName=$sans
extendedKeyUsage=$eku
keyUsage=digitalSignature,keyEncipherment
EOF
  openssl x509 -req -sha256 -days 825 \
    -in "$out/$name.csr" \
    -CA "$out/ca.crt" -CAkey "$out/ca.key" -CAcreateserial \
    -extfile "$out/$name.ext" \
    -out "$out/$name.crt"
  rm -f "$out/$name.csr" "$out/$name.ext"
  chmod 644 "$out/$name.key"
}

issue apisix localhost "DNS:localhost,DNS:apisix,IP:127.0.0.1"
issue core-api core-api "DNS:core-api,DNS:localhost,IP:127.0.0.1"
issue oms-api oms-api "DNS:oms-api,DNS:localhost,IP:127.0.0.1"
issue openbao openbao "DNS:openbao,DNS:localhost,IP:127.0.0.1"
issue postgres postgres "DNS:postgres,DNS:localhost,IP:127.0.0.1"
issue client ordertower-client "DNS:client,DNS:localhost,IP:127.0.0.1" "clientAuth"

rm -f "$out/ca.srl"
echo "Xong. CA: $out/ca.crt"
