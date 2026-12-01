<!-- SPDX-License-Identifier: Apache-2.0 -->
# Kiến trúc hiện tại — OrderTower

> Cập nhật: 01/12/2026, nhánh `feat/dx-os-3tier-foundation`.
> Đây là **trạng thái hiện tại**. Kiến trúc đích 3 tầng xem
> `docs/olp-2026-target-architecture.md`; kế hoạch chuyển đổi xem
> `docs/olp-2026-workplan.md`.

## 1. Tóm tắt

OrderTower hiện có **2 backend deployable + 1 web app chia route group**:

- `core-api` (`services/api/src/main.core.ts`): Tier 1, chỉ nạp
  `CoreModule` (auth, workflow, audit, storage, approvals, notification,
  outbox, metrics); không nạp OMS.
- `oms-api` (`services/api/src/main.oms.ts`): Tier 3, nạp `CoreModule` +
  `OmsModule` (orders, inventory, shipments, returns, tickets, ...).
- `apps/web` (Next.js): Tier 2 dưới `/workspace/*`; Tier 3 OMS ở các route
  gốc (`/orders`, `/warehouse`, `/distribution`, ...); tài xế `/driver`.
- Hạ tầng Docker Compose 13 service: PostgreSQL, Keycloak, APISIX, WAF,
  SeaweedFS, ClamAV, OpenBao, core-api, oms-api, web, Prometheus, Grafana.
- 30 migration SQL (001–030); 65 suite / 739 test API; web typecheck/lint/
  build pass.

Đây là bước tách 3 tầng: **core-api không còn chứa OMS**, UI Tier 2/3 đã
tách route group. Giai đoạn chuyển tiếp vẫn dùng **shared kernel + shared
DB**; Phase 2 của workplan sẽ tách HTTP client/outbox và schema
`core`/`oms`.

## 2. Luồng chạy hiện tại

```text
Browser
  │
  ├─▶ Web Next.js :3000 ──▶ APISIX :9080 ──▶ WAF :8080
  │        │                     │              ├─ core routes ─▶ core-api :3001
  │        │                     │              └─ OMS routes  ─▶ oms-api :3002
  │        │                     ├─▶ Keycloak :8080
  │        │                     └─▶ (public routes)
  │        └─ PKCE S256 ──▶ Keycloak :9080
  │
  └─▶ Keycloak Admin :8081 (loopback)
```

- Web gọi API qua APISIX/WAF (`API_BASE_URL=http://apisix:9080/api`).
- `/api/audit`, `/api/approvals`, `/api/workflow`, `/api/files`,
  `/api/notifications`, `/api/metrics`, `/api/health` → `core-api`.
- Các route còn lại (`/api/orders`, `/api/public/tracking`,
  `/api/telemetry`, ...) → `oms-api`.
- core-api/oms-api chỉ publish loopback `3001`/`3003` (host) để debug;
  traffic thật qua APISIX/WAF.
- Keycloak admin chỉ loopback `127.0.0.1:8081`.
- Public routes: `/api/health`, `/api/openapi.json`,
  `/api/oms/openapi.json`, `/api/public/tracking`, `/api/telemetry/readings`
  (device key).

## 3. Module API

### 3.1. Module lõi — `core-api`

| Module | Trách nhiệm |
|---|---|
| `auth` | Xác thực JWT Keycloak qua JWKS, RBAC 7 vai, `AuthGuard`/`RolesGuard` |
| `tenant` | Claim `tenant_id`, context request, RLS |
| `workflow` | Registry định nghĩa JSON, instance, task, deployment, SLA |
| `approvals` | Phê duyệt dùng chung, người xin không tự duyệt |
| `audit` | Append-only, hash chain SHA-256, verify |
| `storage` | SeaweedFS S3, ClamAV `INSTREAM`, metadata/file |
| `notifications` | Hộp thư theo vai/user, read/unread |
| `outbox` | Event ghi cùng transaction, relay retry/dead-letter |
| `observability` | JSON log, request-id, metrics Prometheus |
| `openapi` | OpenAPI 3.1 cho API |
| `db` | Pool, migration, RLS/tenant trigger |

### 3.2. Module nghiệp vụ — `oms-api`

`orders`, `inventory`, `shipments`, `vehicles`, `drivers`,
`delivery-events`, `channels`, `customers`, `returns`, `assignments`,
`restricted-flags`, `public-tracking`, `tickets`, `bi`, `catalog`,
`ai-assignments`, `assistant`, `address`, `archive`, `automation`,
`telemetry`.

> `bi`, `assistant`, `archive`, `telemetry` có thể chuyển thành module
> Tier 2/analytics thay vì OMS thuần.

## 4. Dữ liệu và migration

- PostgreSQL 16; migration viết tay trong `services/api/src/db/migrations/`.
- 30 file: 001 init → 030 order_history_source_ref.
- Các nhóm chính:
  - 001–014: đơn, workflow, audit, shipment, vehicle, driver, event,
    channel, return, customer, assignment, flag, BI, ticket, file.
  - 015–017: workflow active version, transaction/outbox, tenancy/RLS.
  - 018–022: telemetry/twin, address proposal, lakehouse, automation.
  - 023–030: AI assignment, assistant conversation/rate limit/draft,
    call-log action, route CSKH, cancel approval, source ref.
- `schema_migrations` ghi version; không đổi tên migration đã phát hành.
  Volume cũ có thể còn version cũ (`019_lakehouse_archive`,
  `027_order_history_source_ref`); fresh clone chạy 30 file.
- RLS: `tenant_id` + trigger + `FORCE ROW LEVEL SECURITY`; audit giữ chuỗi
  hash toàn cục.
- Outbox: `outbox_events`; relay 15s; retry/dead-letter.

## 5. Identity và bảo mật

- Keycloak 26.8.1, realm `ordertower`, client `ordertower-web` (PKCE
  public) và `ordertower-portal` (chưa dùng UI).
- Access token chứa audience `ordertower-web`, role, `tenant_id`.
- API xác thực JWT bằng `jose` + JWKS nội bộ; role map sang 7 vai nghiệp vụ.
- MFA TOTP bắt buộc `demo.admin`/`demo.manager` qua required action.
- APISIX OIDC + rate limit + security headers; WAF Coraza/CRS.
- RLS tenant; audit hash chain; file ClamAV fail-closed.
- Cookie web: `httpOnly`, `sameSite=lax`, `Secure` theo `COOKIE_SECURE`
  (đã sửa cả middleware refresh).
- PII: public tracking chỉ trả tỉnh/quận/phường; audit đổi địa chỉ đã mask
  số nhà (xem `services/api/src/common/pii.ts`).

## 6. Web hiện tại

| Nhóm | Màn |
|---|---|
| Tier 2 hub | `/workspace` (H/P/D/I) |
| H | `/workspace/my-work`, `/workspace/notifications`, `/` tổng quan theo vai, `/tracking`, `/driver` |
| P | `/workspace/documents` (e-Office), `/workspace/approvals` |
| D | `/workspace/analytics`, `/workspace/catalog`, `/workspace/cold-data` |
| I | `/workspace/assistant` |
| Tier 3 OMS | `/orders`, `/orders/[id]`, `/warehouse`, `/distribution`, `/customer-care`, `/restricted-list`, `/address-split`, `/fleet-twin` |
| Quản trị | `/admin` (audit, workflow), `/admin/automation` |

Menu sidebar tách `Tier 2 · H-P-D-I` và `Tier 3 · Nghiệp vụ OMS`; layout
`/workspace` có subnav riêng.

## 7. Bốn nguyên lý — trạng thái hiện tại

| Nguyên lý | Hiện tại |
|---|---|
| (i) Hot/cold | Archive Parquet/S3 + manifest + cold analytics + scheduler; chưa purge OLTP |
| (ii) IT/OT | Telemetry HTTP + twin + NGSI-LD tối giản; mô phỏng |
| (iii) Governance | Lineage DX-Score + feedback; chưa catalog/quality toàn hệ |
| (iv) Zero-Trust | WAF, ClamAV, OpenBao dev, RLS, SSO, NetworkPolicy, ArgoCD, backup/restore; chưa DR tự động |

## 8. Kiểm thử và build

- `services/api`: 65 suite / 739 test pass (bao gồm persistence, RLS,
  assistant, workflow, archive, telemetry).
- `apps/web`: typecheck, lint (1 warning hook deps), build pass.
- `reuse lint`: 622/622 file compliant.
- `docker compose config -q`: pass; 13 service (core-api + oms-api).
- `kubectl kustomize infra/gitops/app`: pass.
- CI: reuse, API typecheck/build/test, web typecheck/lint/build, docker build,
  compose.

## 9. Giới hạn đã biết

- Core/OMS đã tách 2 deployable nhưng còn **shared kernel + shared DB**;
  chưa có schema `core`/`oms` riêng và OMS vẫn gọi core service in-process.
- Workspace H-P-D-I đã tách route group `/workspace/*` trong `apps/web`;
  chưa tách thành `apps/workspace` riêng.
- Workflow là state machine JSON; chưa BPMN 2.0/designer.
- AI là tool-calling + truy vấn từ khóa + citation + fallback luật; chưa
  vector RAG/OCR.
- Lakehouse là Parquet + manifest; chưa Iceberg/Trino/DuckDB.
- Twin là telemetry HTTP mô phỏng; chưa MQTT/Orion/PostGIS.
- Lineage trong phạm vi DX-Score; chưa catalog/quality toàn hệ.
- GitOps đã tách `core-api`/`oms-api`/web; APISIX/WAF/Keycloak/Postgres/
  observability vẫn ngoài scope manifest app, chưa có Velero/DR tự động.
- `apps/driver`, `packages/shared` còn là khung; `seeds/sample-orders.json`
  là dữ liệu cũ không dùng.
- `main` đang cũ hơn `dev`; release `v0.1.0` chưa chứa các tính năng mới.

## 10. Hướng chuyển đổi

1. Tách `libs/core`/`libs/oms` + `packages/contracts`; chặn import chéo.
2. Thay shared kernel bằng `CoreClient`/outbox; tách schema `core`/`oms`.
3. Tách `apps/workspace` thành app riêng; dựng H/P/D/I đầy đủ.
4. BPMN/PostgREST/search/event bus/WORM.
5. Archive/purge, telemetry/twin, catalog/quality, TLS/GitOps/DR.
6. PoF + release + demo 15 phút.

Xem chi tiết `docs/olp-2026-workplan.md`.
