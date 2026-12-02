<!-- SPDX-License-Identifier: Apache-2.0 -->
# TLS production (cert-manager)

Manifest mẫu cho cụm có cert-manager:

- `clusterissuer.yaml`: ACME Let's Encrypt (thay email/solver).
- `certificate.yaml`: cert cho `ordertower.local` + `workspace.ordertower.local`,
  secret `ordertower-tls` khớp `ingress.yaml`.

Với nội bộ/air-gapped, thay ClusterIssuer bằng CA nội bộ hoặc Vault/OpenBao
PKI; giữ cùng `secretName`. Workspace app hiện chạy compose; khi đưa lên K8s
cần ingress host riêng hoặc basePath + assetPrefix.
