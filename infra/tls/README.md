<!-- SPDX-License-Identifier: Apache-2.0 -->
# TLS/PKI

- `scripts/gen-dev-certs.sh`: CA + leaf tự ký cho compose TLS dev
  (`infra/tls/certs`, đã gitignore).
- `scripts/gen-pki.sh`: PKI 2 tầng root + intermediate + leaf cho
  production-like (`infra/tls/pki`, đã gitignore).
- Production thật dùng cert-manager (`infra/gitops/tls/`) hoặc
  Vault/OpenBao PKI; không commit private key.

Kiểm tra chain:

```bash
openssl verify -CAfile infra/tls/pki/root/ca.crt \
  -untrusted infra/tls/pki/intermediate/ca.crt \
  infra/tls/pki/leaf/core-api.crt
```

`compose.tls.yaml` hiện dùng cert dev; khi triển khai thật mount cert leaf +
intermediate và trust root ở client/APISIX.
