<!-- SPDX-License-Identifier: Apache-2.0 -->
# GitOps core-api + oms-api + web

Kustomize desired state cho Tier 1 `core-api`, Tier 3 `oms-api` và web trên
Kubernetes, phục vụ nguyên lý (iv) Zero-Trust + GitOps. Thư mục này chỉ deploy
hai API và web; các dịch vụ nền (APISIX, WAF, Keycloak, PostgreSQL, SeaweedFS,
OpenBao, ClamAV) do hạ tầng
hoặc compose/Helm khác quản lý.

## Luồng

```text
Browser ──TLS──▶ Ingress
                  ├── /api, /realms, /resources ──▶ APISIX ──▶ WAF
                  │                                      ├─ core routes ─▶ core-api
                  │                                      └─ còn lại     ─▶ oms-api
                  └── /                          ──▶ ordertower-web
```

- `core-api` và `oms-api` chỉ có `ClusterIP`, không có Ingress riêng.
- NetworkPolicy mặc định chặn toàn bộ ingress/egress trong namespace, chỉ mở
  đúng luồng web → APISIX/Keycloak, APISIX → WAF/Keycloak, WAF → core/oms,
  core/oms → PostgreSQL/SeaweedFS/OpenBao/ClamAV/Keycloak.
- Cookie web đặt `COOKIE_SECURE=true` sau TLS ingress.

## Điều kiện trước khi sync

1. Có ingress controller (manifest dùng `ingressClassName: nginx`) và TLS
   secret `ordertower-tls` (cert-manager hoặc tạo tay).
2. Các service nền nằm trong namespace `ordertower` với label
   `app.kubernetes.io/name` tương ứng: `apisix`, `waf`, `keycloak`,
   `postgres`, `seaweedfs`, `openbao`, `clamav`.
3. Secret `ordertower-secrets`:
   ```bash
   kubectl create namespace ordertower --dry-run=client -o yaml | kubectl apply -f -
   kubectl -n ordertower create secret generic ordertower-secrets \
     --from-literal=DATABASE_URL='postgres://ordertower_app:...@postgres:5432/ordertower_core' \
     --from-literal=OMS_DATABASE_URL='postgres://ordertower_oms:...@postgres:5432/ordertower_oms' \
     --from-literal=OMS_MIGRATIONS_DATABASE_URL='postgres://ordertower_app:...@postgres:5432/ordertower_oms' \
     --from-literal=INTERNAL_API_TOKEN='...' \
     --from-literal=S3_ACCESS_KEY='...' \
     --from-literal=S3_SECRET_KEY='...' \
     --from-literal=OPENBAO_TOKEN='...'
   ```
   `DATABASE_URL` trỏ database core; `OMS_DATABASE_URL` trỏ database OMS và
   là bắt buộc. `OMS_MIGRATIONS_DATABASE_URL` dùng role app (owner) cho Job
   `ordertower-db-migrate`; role `ordertower_oms` chỉ DML, không DDL, không
   CONNECT database core. Job `db-migrate` áp migration/RLS một lần cho từng
   DB; core-api/oms-api đặt `DB_RUN_MIGRATIONS=false`.
   `INTERNAL_API_TOKEN` bảo vệ audit ingest OMS → core; `CORE_API_URL` nằm
   trong configmap. NetworkPolicy mở backend → core-api port 3001 cho luồng này.
4. Keycloak client `ordertower-web` có redirect URI
   `https://ordertower.local/auth/callback` và web origin
   `https://ordertower.local`; `KC_HOSTNAME` trỏ cùng host.
5. Image core/oms (cùng image, khác entrypoint) và web đã push:
   ```bash
   docker build -t ghcr.io/thienba33/ordertower-api:0.1.0 services/api
   docker build -t ghcr.io/thienba33/ordertower-web:0.1.0 apps/web
   docker push ghcr.io/thienba33/ordertower-api:0.1.0
   docker push ghcr.io/thienba33/ordertower-web:0.1.0
   ```
   `core-api` chạy `node dist/main.core.js`; `oms-api` chạy
   `node dist/main.oms.js`. Nếu dùng registry khác, sửa `images` trong
   `kustomization.yaml`.

## Kiểm tra và sync

```bash
kubectl kustomize infra/gitops/app >/dev/null
kubectl apply -f infra/gitops/argocd/application-app.yaml
```

ArgoCD Application `ordertower-app` trỏ path `infra/gitops/app`, target
`dev` (đổi sang `main` sau khi release), tự sync/prune/self-heal.

## Bằng chứng Zero-Trust

- `docker compose port core-api 3001` / `oms-api 3002` chỉ trả loopback;
  client LAN không gọi thẳng API được.
- Ingress chỉ route `/api`, `/realms`, `/resources` qua APISIX; không có
  backend trực tiếp tới core/oms.
- `kubectl get networkpolicy -n ordertower` thấy default-deny + các allow;
  backend chọn theo label `app.kubernetes.io/component=backend`.
- Web config `COOKIE_SECURE=true`, `APP_ORIGIN=https://ordertower.local`.
- core/oms/web chạy non-root, read-only root filesystem, drop ALL capabilities,
  seccomp RuntimeDefault.

## Giới hạn

- Compose local vẫn HTTP; TLS chỉ ở ingress/K8s.
- Kustomize không tạo secret thật và không deploy APISIX/WAF/Keycloak/OpenBao.
- MFA TOTP admin/manager và mask PII public tracking/audit đã có; engine PII
  toàn hệ và WebAuthn thuộc workplan Phase 3/5.
- ClamAV cần egress riêng nếu bật freshclam; policy hiện chỉ mở ingress.
