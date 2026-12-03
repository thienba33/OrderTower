#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Sinh PKI 2 tầng (root + intermediate + leaf) cho production-like TLS.
# Không dùng cho dev mặc định; dev dùng scripts/gen-dev-certs.sh.
set -euo pipefail

export MSYS_NO_PATHCONV=1
out="${1:-infra/tls/pki}"
root="$out/root"
inter="$out/intermediate"
leaf="$out/leaf"
mkdir -p "$root" "$inter" "$leaf"

if [ -f "$root/ca.crt" ] && [ -f "$inter/ca.crt" ]; then
  echo "Đã có PKI trong $out, bỏ qua. Xóa thư mục nếu muốn tạo lại."
  exit 0
fi

echo "Tạo Root CA (10 năm)..."
openssl genrsa -out "$root/ca.key" 4096 >/dev/null 2>&1
openssl req -x509 -new -nodes -sha256 -days 3650 \
  -key "$root/ca.key" \
  -subj "/CN=OrderTower Root CA/O=OrderTower" \
  -addext "basicConstraints=critical,CA:TRUE" \
  -addext "keyUsage=critical,keyCertSign,cRLSign" \
  -out "$root/ca.crt"

echo "Tạo Intermediate CA (5 năm)..."
openssl genrsa -out "$inter/ca.key" 4096 >/dev/null 2>&1
openssl req -new -sha256 -key "$inter/ca.key" \
  -subj "/CN=OrderTower Intermediate CA/O=OrderTower" \
  -out "$inter/ca.csr"
cat >"$inter/ca.ext" <<'EOF'
basicConstraints=critical,CA:TRUE,pathlen:0
keyUsage=critical,keyCertSign,cRLSign
subjectKeyIdentifier=hash
authorityKeyIdentifier=keyid,issuer
EOF
openssl x509 -req -sha256 -days 1825 \
  -in "$inter/ca.csr" \
  -CA "$root/ca.crt" -CAkey "$root/ca.key" -CAcreateserial \
  -extfile "$inter/ca.ext" \
  -out "$inter/ca.crt"
rm -f "$inter/ca.csr" "$inter/ca.ext"

issue() {
  local name="$1" cn="$2" sans="$3"
  openssl genrsa -out "$leaf/$name.key" 2048 >/dev/null 2>&1
  openssl req -new -sha256 -key "$leaf/$name.key" \
    -subj "/CN=$cn/O=OrderTower" -out "$leaf/$name.csr"
  cat >"$leaf/$name.ext" <<EOF
subjectAltName=$sans
extendedKeyUsage=serverAuth,clientAuth
keyUsage=digitalSignature,keyEncipherment
subjectKeyIdentifier=hash
authorityKeyIdentifier=keyid,issuer
EOF
  openssl x509 -req -sha256 -days 825 \
    -in "$leaf/$name.csr" \
    -CA "$inter/ca.crt" -CAkey "$inter/ca.key" -CAcreateserial \
    -extfile "$leaf/$name.ext" \
    -out "$leaf/$name.crt"
  cat "$leaf/$name.crt" "$inter/ca.crt" >"$leaf/$name.chain.crt"
  rm -f "$leaf/$name.csr" "$leaf/$name.ext"
  chmod 644 "$leaf/$name.key"
}

issue apisix localhost "DNS:localhost,DNS:apisix,IP:127.0.0.1"
issue core-api core-api "DNS:core-api,DNS:localhost,IP:127.0.0.1"
issue oms-api oms-api "DNS:oms-api,DNS:localhost,IP:127.0.0.1"
issue openbao openbao "DNS:openbao,DNS:localhost,IP:127.0.0.1"
issue client ordertower-client "DNS:client,DNS:localhost,IP:127.0.0.1"

openssl verify -CAfile "$root/ca.crt" -untrusted "$inter/ca.crt" \
  "$leaf/apisix.crt" "$leaf/core-api.crt" "$leaf/oms-api.crt" >/dev/null

rm -f "$root/ca.srl" "$inter/ca.srl"
echo "Xong. Root: $root/ca.crt; Intermediate: $inter/ca.crt; Leaf: $leaf/"
