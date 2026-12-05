<!-- SPDX-License-Identifier: Apache-2.0 -->
# Kiến trúc hiện tại - OrderTower

> Cập nhật: 05/12/2026, nhánh `dev`.
> Đây là **trạng thái hiện tại**. Kiến trúc đích 3 tầng xem
> `docs/olp-2026-target-architecture.md`; kế hoạch chuyển đổi xem
> `docs/olp-2026-workplan.md`.

## Mục lục

- [1. Tóm tắt](#1-tóm-tắt)
- [2. Luồng chạy hiện tại](#2-luồng-chạy-hiện-tại)
- [3. Module API](#3-module-api)
- [4. Dữ liệu và migration](#4-dữ-liệu-và-migration)
- [5. Identity và bảo mật](#5-identity-và-bảo-mật)
- [6. Web hiện tại](#6-web-hiện-tại)
- [7. Bốn nguyên lý - trạng thái hiện tại](#7-bốn-nguyên-lý---trạng-thái-hiện-tại)
- [8. Kiểm thử và build](#8-kiểm-thử-và-build)
- [9. Giới hạn đã biết](#9-giới-hạn-đã-biết)
- [10. Hướng chuyển đổi](#10-hướng-chuyển-đổi)

## 1. Tóm tắt

OrderTower hiện có **3 backend deployable + 1 web app chính** (`:3000`,
chứa cả Tier 2 H-P-D-I và Tier 3 OMS); `apps/workspace`/`apps/oms` là app
tách rời tùy chọn, không chạy mặc định:

- `core-api` (`services/api/src/main.core.ts`): Tier 1, chỉ nạp
  `CoreModule` (auth, workflow, audit, storage, approvals, notification,
  outbox, metrics); không nạp OMS.
- `oms-api` (`services/api/src/main.oms.ts`): Tier 3, nạp Auth/Tenant/
  Observability + `OmsModule` (orders, inventory, shipments, returns, tickets,
  ...); dịch vụ core đi qua `CoreClient`/outbox, không import `CoreModule` tổng.
- `insight-api` (`services/api/src/main.insight.ts`): Tier 2 capability API
  cho BI/catalog/archive/assistant/telemetry; workspace và OMS gọi qua
  APISIX/WAF. Giai đoạn chuyển tiếp dùng chung provider OMS; có thể chuyển
  sang gọi `oms-api` HTTP khi cần tách DB tuyệt đối.
- `main.ts` chọn `APP_MODE=all|core|oms|insight`; `libs/core`/`libs/oms`/
  `libs/insight` là boundary công khai, `dependency-cruiser` chặn core -> OMS.
  `packages/contracts` giữ snapshot OpenAPI Tier 1/3 + JSON Schema.
- `apps/web` (Next.js, `:3000`): UI chính, chứa `/workspace` (Tier 2 H-P-D-I)
  và các route OMS/admin (Tier 3). Sidebar 20 mục, 2 nhóm lớn (Nghiệp vụ,
  Không gian làm việc), mỗi nhóm gom theo chức năng; không ghi nhãn
  Tier/H-P-D-I trên sidebar.
- `apps/workspace` (Next.js) và `apps/oms` (Next.js): app tách rời tùy chọn,
  tái dùng page/component `apps/web`; không nằm trong compose mặc định.
- D/I không còn nằm trong `OmsModule`; OMS API chỉ còn nghiệp vụ đơn/kho/
  vận tải. `insight-api` phục vụ D/I cho cả workspace và OMS.
- Dữ liệu tách database vật lý: `ordertower_core` (schema `core`) cho Tier 1
  và `ordertower_oms` (schema `oms`) cho Tier 3; mỗi DB chỉ còn
  `schema_migrations` ở `public`. `core-api` dùng `DB_SEARCH_PATH=core,public`,
  `oms-api` dùng `oms,public`.
- Tách quyền DB: `core-api` dùng role `ordertower_app` (owner/migration +
  RLS); `oms-api` dùng role `ordertower_oms` chỉ DML, không DDL, và chờ
  schema/RLS sẵn sàng (`DB_APP_ROLE=oms`, `DB_RUN_MIGRATIONS=false`).
  `ordertower_oms` không có CONNECT vào `ordertower_core`.
- `db-migrate` chạy migration/RLS một lần cho từng DB trước khi API khởi
  động; `DB_MIGRATION_SCOPE=core|oms` lọc migration theo tên (`_oms_`).
- Hạ tầng Docker Compose 14 service mặc định (18 khi bật đủ profile
  `secrets` và `observability`): PostgreSQL + PostGIS, Keycloak, APISIX,
  WAF, SeaweedFS, ClamAV, Mosquitto, core-api, oms-api, insight-api,
  db-migrate, postgrest-core, postgrest-oms, web; OpenBao + openbao-init ở
  profile `secrets`, Prometheus + Grafana ở profile `observability`.
- 60 migration SQL (001-057); 102 suite / 1108 test API; web typecheck/lint/
  build pass.

Đây là bước tách 3 tầng: **core-api không còn chứa OMS**, UI Tier 2/3 đã
tách route group, dữ liệu đã tách database vật lý (`ordertower_core`/
`ordertower_oms`) và OMS dùng role DML-only. Audit của OMS đã đi qua
outbox + HTTP ingest (`audit.record`); notifications, approvals, storage và
workflow instance đã đi qua CoreClient HTTP. OMS không còn import
`CoreModule` tổng; id counters và order outbox đã tách sang `oms`; audit
read và workflow version store cũng đi qua CoreClient. OMS **không còn đọc/
ghi dữ liệu bảng core**; core đọc dữ liệu OMS (workflow task/storage) qua
`OmsClient` HTTP, không query chéo schema. Compensation order/workflow nằm
trong `oms.workflow_compensations` và retry qua restart.

## 2. Luồng chạy hiện tại

```text
Browser
  |
  +-> Web Next.js :3000 --> APISIX :9080 --> WAF :8080
  |        |                     |              +- core routes -> core-api :3001
  |        |                     |              +- OMS routes  -> oms-api :3002
  |        |                     +-> Keycloak :8080
  |        |                     +-> (public routes)
  |        +- PKCE S256 --> Keycloak :9080
  |
  +-> Keycloak Admin :8081 (loopback)
```

- Web gọi API qua APISIX/WAF (`API_BASE_URL=http://apisix:9080/api`).
- `/api/audit`, `/api/approvals`, `/api/workflow`, `/api/files`,
  `/api/notifications`, `/api/metrics`, `/api/health` -> `core-api`.
- Các route còn lại (`/api/orders`, `/api/public/tracking`,
  `/api/telemetry`, ...) -> `oms-api`.
- OMS gọi nội bộ core-api `POST /api/audit/ingest` bằng
  `X-Internal-Token` (`INTERNAL_API_TOKEN`); NetworkPolicy chỉ mở
  backend -> core-api:3001.
- Notifications của OMS đi qua CoreClient:
  `/api/notifications/internal/{ingest,list,all,read,read-all}`; OMS không
  đọc/ghi trực tiếp bảng `core.notifications`.
- Approvals của OMS đi qua CoreClient:
  `/api/approvals/internal/{request,get,list,approve,reject,mark-applied}`;
  OMS không đọc/ghi trực tiếp bảng `core.approvals`.
- Files/storage của OMS đi qua CoreClient:
  `/api/files/internal/{upload,list,get,content,delete,proof-photo}`; OMS
  không đọc/ghi trực tiếp bảng `core.files`.
- Workflow instance của OMS đi qua CoreClient:
  `/api/workflow/internal/instances/{start,transition,get,find,list,suspend,
  resume,terminate}`; OMS không đọc/ghi trực tiếp `core.workflow_instances`.
- core-api/oms-api chỉ publish loopback `3001`/`3003` (host) để debug;
  traffic thật qua APISIX/WAF.
- Keycloak admin chỉ loopback `127.0.0.1:8081`.
- Public routes: `/api/health`, `/api/openapi.json`,
  `/api/oms/openapi.json`, `/api/public/tracking`, `/api/telemetry/readings`
  (device key).

## 3. Module API

### 3.1. Module lõi - `core-api`

| Module | Trách nhiệm |
|---|---|
| `auth` | Xác thực JWT Keycloak qua JWKS, RBAC 7 vai, `AuthGuard`/`RolesGuard` |
| `tenant` | Claim `tenant_id`, context request, RLS |
| `workflow` | Registry JSON từ file + DB, instance, task, deployment, SLA, uỷ quyền task; BPMN 2.0 export/import/preview, BPMN runtime `bpmn-engine`, đồng bộ OMS |
| `approvals` | Phê duyệt dùng chung, người xin không tự duyệt; OMS dùng CoreClient |
| `audit` | Append-only, hash chain SHA-256, WORM trigger, verify + search; ingest nội bộ từ OMS |
| `storage` | SeaweedFS S3, ClamAV `INSTREAM`, metadata/file, versioning `documentId/version`, signed URL ngắn hạn, retention scheduler; OMS dùng CoreClient |
| `notifications` | Hộp thư theo vai/user, read/unread; OMS dùng CoreClient |
| `outbox` | Event ghi cùng transaction, relay retry/dead-letter; OMS audit publisher |
| `observability` | JSON log, request-id, metrics Prometheus |
| `openapi` | OpenAPI 3.1 cho API |
| `db` | Pool, migration, RLS/tenant trigger |

### 3.2. Module nghiệp vụ - `oms-api`

`orders`, `inventory`, `shipments`, `vehicles`, `drivers`,
`delivery-events`, `channels`, `customers`, `returns`, `assignments`,
`restricted-flags`, `public-tracking`, `tickets`, `ai-assignments`,
`address`, `call-stats`, `cskh-agent-status`, `dispatch-waves`,
`my-work`, `seed`.

> `bi`, `assistant`, `archive`, `telemetry`, `catalog`, `automation` đã tách
> sang `insight-api` (mục 1), không còn trong `OmsModule`.

## 4. Dữ liệu và migration

- PostgreSQL 16; migration viết tay trong `services/api/src/db/migrations/`.
- 60 file: 001 init -> 057 workflow mặc định v3.
- Các nhóm chính:
  - 001-014: đơn, workflow, audit, shipment, vehicle, driver, event,
    channel, return, customer, assignment, flag, BI, ticket, file.
  - 015-017: workflow active version, transaction/outbox, tenancy/RLS.
  - 018-022: telemetry/twin, address proposal, lakehouse, automation.
  - 023-030: AI assignment, assistant conversation/rate limit/draft,
    call-log action, route CSKH, cancel approval, source ref.
  - 031: tách schema - chuyển bảng lõi sang `core`.
  - 032-033: chuyển bảng OMS sang `oms` và cấp quyền DML cho role OMS;
    `public` chỉ còn `schema_migrations`.
  - 034-035: audit outbox idempotency (`source_event_id`) và policy cho
    core relay đọc outbox mọi tenant.
  - 036: `oms.audit_outbox` + publisher OMS đẩy audit qua HTTP sang core.
  - 037-038: `oms.id_counters` và `oms.outbox_events` tách khỏi core.
  - 039: `oms.workflow_compensations` cho hàng đợi bù trừ workflow bền vững.
  - 040: trigger append-only (WORM) + index tra cứu `core.audit_log`.
  - 041: `core.workflow_definitions` + `oms.workflow_definitions` cho
    BPMN import persist và đồng bộ runtime.
  - 042: schema `api` + view read-only cho PostgREST ở core/OMS.
  - 043: `api.set_tenant()` pre-request + view lọc tenant cho PostgREST.
  - 044: `core.audit_checkpoints` append-only cho checkpoint ra S3.
  - 045: `core.workflow_task_delegations` cho uỷ quyền task.
  - 046: `core.bpmn_runtime_instances` cho BPMN runtime `bpmn-engine`.
  - 047: `document_id`/`version`/`is_current` cho versioning file.
  - 048: `sha256` + `replica_key` cho checkpoint audit.
  - 049: `core.form_definitions`/`core.form_submissions` cho form designer.
  - 050: PostGIS `geom Point(4326)` + GIST cho telemetry.
  - 051-053: yêu cầu chia đơn theo đợt, trạng thái tác vụ CSKH, đợt điều xe.
  - 054-056: tọa độ đơn, giữ hàng lúc tạo đơn, phê duyệt ticket.
  - 057: workflow mặc định v3 cho DB mới.
- `schema_migrations` ghi version; không đổi tên migration đã phát hành.
  Volume cũ có thể còn version cũ (`019_lakehouse_archive`,
  `027_order_history_source_ref`); fresh clone nạp baseline 001-039.
- Database vật lý: `ordertower_core` (schema `core`) và `ordertower_oms`
  (schema `oms`). `DB_SEARCH_PATH`: core = `core,public`, OMS = `oms,public`.
  `schema_migrations` giữ ở `public` mỗi DB. `db-migrate` chạy DDL/RLS một
  lần cho từng DB; API đặt `DB_RUN_MIGRATIONS=false`.
  `DB_MIGRATION_SCOPE=core|oms` lọc migration theo token `_oms_` trong tên;
  baseline nằm trong `infra/postgres/init/baseline/`.
  Test pg-mem bỏ qua 031-057 vì không hỗ trợ `ALTER TABLE ... SET SCHEMA`,
  grant và policy nâng cao.
- Role DB: `ordertower_app` sở hữu schema/migration và bật RLS;
  `ordertower_oms` chỉ có `SELECT/INSERT/UPDATE/DELETE` trên schema `oms`,
  `USAGE/SELECT` trên sequence, `EXECUTE` function - không `CREATE`, không
  CONNECT vào `ordertower_core`.
  `oms-api` chờ `oms.orders` có RLS trước khi phục vụ; `core-api` chờ
  `core.workflow_instances`. Chỉ `db-migrate` chạy migration/RLS.
  `DB_APP_ROLE=oms` buộc OMS đọc `OMS_DATABASE_URL`; core-api luôn dùng
  `DATABASE_URL` kể cả khi secret dùng chung envFrom.
  Volume cũ chạy `make db-roles` và `make db-split` để tạo/cập nhật role,
  database và grant.
- RLS: `tenant_id` + trigger + `FORCE ROW LEVEL SECURITY`; audit giữ chuỗi
  hash toàn cục. `outbox_events` có policy riêng cho `ordertower_app` để
  relay nền đọc mọi tenant; role OMS vẫn bị lọc theo tenant.
- Outbox core: `core.outbox_events` cho order/automation; relay core 5s.
- Audit outbox OMS: `oms.audit_outbox` ghi trong cùng transaction nghiệp vụ
  (`AUDIT_MODE=outbox`); publisher OMS 5s gọi HTTP `POST /api/audit/ingest`
  sang core (internal token). Payload mang `tenantId`; core chạy lại tenant
  context trước khi append `audit_log` với `source_event_id` chống trùng;
  retry/dead-letter.
- Audit trực tiếp vẫn dùng cho core-api và test (`AUDIT_MODE=direct`).
- Audit checkpoint: scheduler core ghi `{seq,hash,checked}` + SHA-256 ra
  primary/replica object storage; `replica_key` lưu DB; verify so hash
  primary/replica; Object Lock tùy chọn qua `AUDIT_WORM_OBJECT_LOCK`. Bucket
  checkpoint tách qua `AUDIT_CHECKPOINT_S3_BUCKET`; replica dùng endpoint/
  credential/region riêng qua `AUDIT_REPLICA_S3_*`.
- Storage: metadata/hash ở `core.files`; object ở SeaweedFS S3. API ký URL
  tải ngắn hạn bằng `S3_PUBLIC_ENDPOINT` (30-3600s). Retention chạy ở core
  theo `FILE_RETENTION_DAYS`/`FILE_RETENTION_INTERVAL_MS`; 0 = tắt.
- PostgREST: `postgrest-core`/`postgrest-oms` chỉ đọc schema `api` (view tổng
  hợp, không PII) bằng role `ordertower_read` chỉ SELECT; APISIX route
  `/api/auto/{core,oms}/*` xác thực JWT và chuyển `X-Userinfo`; pre-request
  `api.set_tenant()` set `app.tenant_id` để view lọc tenant. Loopback
  `:3004`/`:3005` vẫn chỉ dùng nội bộ.

## 5. Identity và bảo mật

- Keycloak 26.8.1, realm `ordertower`, client `ordertower-web` (PKCE
  public), `ordertower-portal` (chưa dùng UI) và `ordertower-service`
  (confidential, service account).
- Access token chứa audience `ordertower-web`, role, `tenant_id`.
- API xác thực JWT bằng `jose` + JWKS nội bộ; role map sang 7 vai nghiệp vụ.
- Service account `ordertower-service` lấy token bằng client_credentials;
  `make keycloak-service-role` gán role `dispatcher` + `realm-management`
  (`view-users`/`query-users`/`manage-users`) và bật
  `standard.token.exchange.enabled`; token exchange V2 service->`ordertower-web`
  đã kiểm chứng.
- `admin-users` (core-api) gọi Keycloak Admin API bằng service token:
  list user, đọc/gán/gỡ client role; chỉ vai Quản trị viên.
- MFA TOTP bắt buộc `demo.admin`/`demo.manager` qua required action.
- APISIX OIDC + rate limit + security headers; WAF Coraza/CRS.
- Internal token `INTERNAL_API_TOKEN` cho audit ingest OMS -> core; so sánh
  timing-safe, endpoint từ chối OMS và request thiếu/sai token. Có thể thay
  dần bằng service account/mTLS.
- Profile TLS/mTLS (`compose.tls.yaml`): APISIX HTTPS `:9443`; core-api/
  oms-api HTTPS bắt buộc client cert (`TLS_REQUEST_CERT`); Caddy WAF và
  OMS->core (undici Agent) dùng client cert; Prometheus scrape HTTPS + mTLS.
  OpenBao production-like: Raft, TLS, AppRole, audit file declarative.
  Script `scripts/gen-dev-certs.sh` chỉ dùng local; production dùng
  cert-manager/CA thật. Web/Keycloak local vẫn HTTP sau TLS ingress ở K8s.
- RLS tenant; audit hash chain + trigger append-only (WORM) chặn
  UPDATE/DELETE/TRUNCATE; tra cứu audit qua `/api/audit/search`; file ClamAV
  fail-closed.
- Cookie web: `httpOnly`, `sameSite=lax`, `Secure` theo `COOKIE_SECURE`
  (đã sửa cả middleware refresh).
- PII: public tracking chỉ trả tỉnh/quận/phường; audit đổi địa chỉ đã mask
  số nhà (xem `services/api/src/common/pii.ts`).

## 6. Web hiện tại

| Nhóm | Màn |
|---|---|
| Tổng quan | `/workspace` (hub), `/` tổng quan theo vai |
| Công việc (H/P) | `/workspace/my-work` (Việc của tôi), `/workspace/approvals` (Phê duyệt) |
| Dữ liệu và trí tuệ (D/I) | `/workspace/analytics` (Phân tích), `/workspace/assistant` (Trợ lý AI) |
| Tier 3 OMS | `/orders`, `/orders/[id]`, `/ticket-queue`, `/warehouse`, `/warehouse/my-work`, `/distribution`, `/dispatch-waves`, `/customer-care`, `/restricted-list`, `/address-split`, `/fleet-twin` |
| Quản trị | `/admin` (audit, workflow), `/admin/automation` |

Sidebar của web app `:3000` có 20 mục, 2 nhóm lớn: `Nghiệp vụ` (Tier 3,
gom theo chức năng: Đơn hàng, Kho và vận chuyển, Khách hàng, Hệ thống) và
`Không gian làm việc` (Tier 2, trang Tổng quan + 2 nhóm con: Công việc,
Dữ liệu và trí tuệ). Không ghi nhãn Tier/H-P-D-I trên sidebar; 4 không
gian H/P/D/I chỉ còn trong deck, kịch bản và tài liệu đối chiếu. Trang
`/workspace` là hub; không cần cổng UI thứ hai cho demo.

- Web dùng luồng Authorization Code + PKCE S256 với Keycloak. Người
  dùng bấm nút đăng nhập, Keycloak xác thực, web đổi code lấy token ở
  phía server. Token chỉ nằm trong cookie httpOnly, không có form
  tên đăng nhập và mật khẩu nào trong web.
- API xác thực JWT bằng `jose` qua JWKS nội bộ
  (`KEYCLOAK_INTERNAL_URL`, mặc định `http://keycloak:8080`). Vai trò
  Keycloak ánh xạ sang tên nghiệp vụ: admin -> Quản trị viên,
  dispatcher -> Điều phối viên, warehouse-staff -> Nhân viên kho,
  customer-service -> Nhân viên chăm sóc khách hàng, driver -> Tài xế,
  manager -> Quản lý, customer -> Khách hàng mô phỏng. Vai trò không
  có trong bảng ánh xạ bị bỏ. Người thực hiện và vai trò không bao giờ
  lấy từ body request.
- Tài khoản demo trong realm `ordertower`: `demo.admin`,
  `demo.dispatcher`, `demo.warehouse-staff` (+`-2`..`-5`),
  `demo.customer-service` (+`demo.cskh-2`..`demo.cskh-4`),
  `demo.driver` (+`driver.hoa/phuc/dung/thanh`), `demo.manager`, `demo.customer`; mật khẩu demo đặt
  qua biến môi trường, không ghi trong repo.

## 7. Bốn nguyên lý - trạng thái hiện tại

| Nguyên lý | Hiện tại |
|---|---|
| (i) Hot/cold | Archive Parquet/S3 + manifest + cold analytics + scheduler; chưa purge OLTP |
| (ii) IT/OT | Telemetry HTTP + twin + NGSI-LD tối giản; mô phỏng |
| (iii) Governance | Lineage DX-Score + feedback; chưa catalog/quality toàn hệ |
| (iv) Zero-Trust | WAF, ClamAV, OpenBao dev/prod TLS + AppRole, RLS, SSO, mTLS nội bộ profile, NetworkPolicy, ArgoCD, backup/restore; chưa DR tự động |

## 8. Kiểm thử và build

- `services/api`: 102 suite / 1108 test pass (bao gồm persistence, RLS,
  assistant, workflow, archive, telemetry, compensation, auth/PII/TLS,
  contract snapshot, APP_MODE, forms/OCR, ticket queue, dispatch waves).
- `npm run lint:deps`: 302 module, 0 vi phạm core -> OMS.
- `compose.tls.yaml`: `make tls-smoke` 8/8 pass (APISIX TLS, core/oms mTLS,
  OpenBao TLS + AppRole, từ chối client không cert).
- `apps/web`: typecheck, lint (1 warning hook deps), build pass.
- `apps/workspace`/`apps/oms` (tùy chọn): typecheck, lint, build pass.
- `reuse lint`: 938/938 file compliant.
- `docker compose config -q`: pass; 14 service mặc định (18 khi bật đủ profile).
- `kubectl kustomize infra/gitops/app`: pass.
- CI: reuse, API typecheck/build/test, web typecheck/lint/build, docker build,
  compose.

## 9. Giới hạn đã biết

- Core/OMS đã tách deployable, database vật lý (`ordertower_core`/
  `ordertower_oms`) và role DB (`ordertower_app` vs `ordertower_oms`
  DML-only); audit OMS đã qua `oms.audit_outbox` + HTTP ingest,
  notifications/approvals/storage/workflow instance, audit read và workflow
  version store đã qua CoreClient; OMS không còn import `CoreModule` tổng;
  `id_counters` và order outbox đã tách sang schema `oms`. OMS **không còn
  đọc/ghi dữ liệu bảng core**; core đọc dữ liệu OMS (workflow task/storage)
  qua `OmsClient` HTTP, không query chéo schema. Order + workflow có
  compensation bền vững trong `oms.workflow_compensations`, retry qua
  restart. Phase 2b đã xong.
- UI chính là `apps/web` (`:3000`) với route group `/workspace/*` cho Tier 2
  và route OMS/admin cho Tier 3. `apps/workspace`/`apps/oms` là app tách rời
  tùy chọn, tái dùng page/component web qua `experimental.externalDir`.
- Order-flow vẫn chạy state machine JSON; đã có BPMN 2.0 export/import
  persist, designer view, đồng bộ OMS và BPMN runtime `bpmn-engine` song song
  cho definition BPMN.
- AI là tool-calling + truy vấn từ khóa + citation + fallback luật; chưa
  vector RAG (OCR đã có qua Tesseract).
- Lakehouse là Parquet + manifest; chưa Iceberg/Trino (DuckDB đã có cho
  cold query).
- Twin là telemetry mô phỏng (HTTP + MQTT); chưa Orion (MQTT và PostGIS đã có).
- Lineage trong phạm vi DX-Score; chưa catalog/quality toàn hệ.
- GitOps đã tách `core-api`/`oms-api`/web; APISIX/WAF/Keycloak/Postgres/
  observability vẫn ngoài scope manifest app, chưa có Velero/DR tự động.
- `apps/driver`, `packages/shared` còn là khung; `seeds/sample-orders.json`
  là dữ liệu cũ không dùng.
- `main` chậm `dev` 41 commit; release `v1.0.0` đang chuẩn bị (tag từ `main` sau khi merge).

## 10. Hướng chuyển đổi

1. Tách `libs/core`/`libs/oms` + `packages/contracts`; chặn import chéo.
2. Thay shared kernel bằng `CoreClient`/outbox; tách database core/oms hoàn
   toàn (schema + role DB đã xong ở Phase 2a/2b.1/2b.2).
3. Dựng H/P/D/I đầy đủ trong `/workspace` của web `:3000`; app tách rời là
   tùy chọn.
4. BPMN/PostgREST/search/event bus/WORM.
5. Archive/purge, telemetry/twin, catalog/quality, TLS/GitOps/DR.
6. PoF + release + demo 15 phút.

Xem chi tiết `docs/olp-2026-workplan.md`.
