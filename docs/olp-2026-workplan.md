<!-- SPDX-License-Identifier: Apache-2.0 -->
# Workplan OLP PMNM 2026 - OrderTower DX-OS Open-Core

> Kế hoạch triển khai để đạt yêu cầu đề OLP PMNM 2026. Không giới hạn thời
> gian; thứ tự ưu tiên theo rủi ro và giá trị chấm điểm.
> Kiến trúc đích: `docs/olp-2026-target-architecture.md`.
> Đối chiếu hiện trạng: `docs/olp-2026-mapping.md`.
> Bản demo hiện tại dùng **một web app `:3000`** cho cả Tier 2 và Tier 3;
> các app tách rời `apps/workspace`/`apps/oms` chỉ là tùy chọn.

## Mục lục

- [1. Phân loại công việc](#1-phân-loại-công-việc)
- [2. Phases](#2-phases)
- [3. Parallel workstreams](#3-parallel-workstreams)
- [4. Test strategy](#4-test-strategy)
- [5. CI/CD](#5-cicd)
- [6. PoF checklist](#6-pof-checklist)
- [7. Demo checklist](#7-demo-checklist)
- [8. Rủi ro và giảm thiểu](#8-rủi-ro-và-giảm-thiểu)
- [9. Definition of Done toàn dự án](#9-definition-of-done-toàn-dự-án)

## 1. Phân loại công việc

### Bắt buộc để đạt (Must)

| ID | Work package | Đầu ra | Điều kiện đạt |
|---|---|---|---|
| M1 | Tách 3 tầng | `services/api` (`main.core.ts`/`main.oms.ts`), `apps/web` (route Tier 2/3) | Core chạy độc lập, không UI; UI chỉ gọi API |
| M2 | Identity/SSO | Keycloak realm/client, PKCE, MFA, RBAC, tenant | Login SSO; MFA admin/manager; 403 đúng vai |
| M3 | API Gateway/WAF | APISIX route theo tầng, OIDC, rate limit, WAF, TLS | Public/protected route đúng; WAF chặn injection |
| M4 | Dữ liệu cấu trúc | Postgres schema core/oms, migration, RLS, audit, outbox | RLS 2 tenant; audit verify; transaction |
| M5 | Dữ liệu phi cấu trúc | SeaweedFS + ClamAV + metadata/version | File sạch tải được; EICAR bị chặn |
| M6 | Workflow | BPMN 2.0 engine + task/SLA/approval | Deploy process, claim task, complete, audit |
| M7 | Tier 2 H-P-D-I | `apps/web` `/workspace` 4 không gian + luồng flagship | Upload -> duyệt -> notify -> audit -> AI -> lineage |
| M8 | Bốn nguyên lý | Archive/purge; telemetry/twin; catalog/quality; zero-trust/GitOps/DR | Mỗi nguyên lý có demo + test |
| M9 | PoF | License/SPDX/SBOM, public repo, CI build, docs, bug tracker | Hồ sơ PoF đầy đủ; `reuse lint` pass |
| M10 | Demo | Runbook 15 phút, slide, video, public URL, fallback | Dry run 3 lần không lỗi |

### Nên có để điểm cao (Should)

| ID | Work package | Giá trị |
|---|---|---|
| S1 | BPMN designer (`bpmn-js`) + form designer | Trình diễn workflow trực quan |
| S2 | PostgREST auto API | Đúng năng lực "API từ DB + RLS" |
| S3 | Full-text + vector search | H/I space mạnh |
| S4 | RAG + OCR + agent portal | I space thực chất |
| S5 | NATS/WebSocket realtime | Thông báo/twin thời gian thực |
| S6 | PostGIS/WebGIS + NGSI-LD đầy đủ | D space, digital twin |
| S7 | Data catalog/quality dashboard | (iii) governance |
| S8 | Velero/pgBackRest + restore drill | (iv) recovery |
| S9 | e-Office/e-signature | P space flagship |
| S10 | Tài xế trong web app (không tách PWA/app riêng) | H space mobile; app native làm sau nộp |

### Không cần làm (Out of scope)

- Full POS/WMS/TMS, LMS/EMR/CRM/BMS/SCADA.
- Phủ hết 7 lớp công nghệ.
- Blockchain, HSM phần cứng thật, multi-cloud.
- Native mobile (màn Tài xế trong web app đủ cho demo; app native làm sau nộp).
- Microservice hóa mọi module (3 deployable là đủ).

## 2. Phases

> **Trạng thái nhánh `feat/dx-os-3tier-foundation`:** Phase 0 đã làm phần
> lớn (trừ merge `dev` -> `main` và release); Phase 1/2a/2b.1/2b.2 đã tách
> được `core-api`/`oms-api` + UI `/workspace/*` + schema `core`/`oms` +
> role DB DML-only cho OMS; Phase 2b.3 đã có audit outbox OMS + HTTP ingest;
> Phase 2b.4 đã có notifications qua CoreClient;
> Phase 2b.6 đã có approvals qua CoreClient;
> Phase 2b.7 đã có storage qua CoreClient;
> Phase 2b.8 đã có workflow instance qua CoreClient, OMS bỏ CoreModule tổng;
> Phase 2b.9 đã tách id counters/order outbox sang OMS;
> Phase 2b.10 đã đưa audit read/workflow version/SLA qua CoreClient;
> Phase 2b.11 đã có OmsClient ngược, core không query chéo OMS;
> Phase 2b.12 đã có saga-lite bù trừ order + workflow;
> Phase 2b.13 đã có hàng đợi compensation bền vững + tách database vật lý
> `ordertower_core`/`ordertower_oms` + migration per schema;
> còn app workspace riêng (Phase 4), BPMN/designer, drive/wiki, vector RAG.
> Phase 3 đã có My Work + e-Office documents + catalog/quality;
> Phase 3a đã có audit WORM + tra cứu audit;
> Phase 3b đã có signed URL + retention cho storage;
> Phase 3c đã có BPMN 2.0 export + designer view (MVP);
> Phase 3d đã persist BPMN import + đồng bộ definition/active sang OMS;
> Phase 3e đã có PostgREST read-only views;
> Phase 3f đã có Keycloak service account (client_credentials) + standard token
> exchange V2; Phase 3g đã có user admin API qua service account;
> Phase 1 đã xong modular/contracts/APP_MODE; Phase 2a-2b đã xong;
> Phase 3h đã có PostgREST qua APISIX + tenant RLS;
> Phase 3i đã có audit checkpoint ra object storage (WORM off-site lite);
> Phase 3j đã có uỷ quyền task workflow (delegation);
> Phase 3k đã có BPMN runtime thật (bpmn-engine) cho definition BPMN;
> Phase 3l đã có storage versioning (documentId + version + current);
> Phase 3m đã có checkpoint replica + SHA-256 + object lock tùy chọn;
> Phase 3n đã có profile TLS/mTLS + OpenBao production-like;
> Phase 3o đã có bộ test bảo mật/PII; Phase 3 đạt exit criteria.
> Phase 4 đã có workspace độc lập + H/P/D/I mở rộng;
> Phase 5 đã có MQTT/PostGIS/DuckDB + PKI/restore drill; Phase 6-7 còn tiếp.
> Cập nhật 05/12/2026 (trên `dev`): Tier 2 rút gọn còn Tổng quan + 4 trang
> theo PR #216; Phase 6 đang làm (sửa giấy phép, CHANGELOG `[1.0.0]`,
> release v1.0.0 chờ merge `dev` -> `main`); Phase 7 đã có runbook final
> (`docs/demo-final-runbook.md`), còn slide/video/public URL.

### Phase 0 - Baseline và phát hành (1-2 ngày)

- Merge `dev` -> `main`; tag/release mới.
- Sửa README/architecture/CHANGELOG/LICENSES theo số liệu thực tế.
- CI chạy typecheck/build/test/compose.
- Fix cookie Secure, public OpenAPI, PII public tracking/audit.
- Thêm `/workspace` hub + nhãn H-P-D-I.
- Thêm smoke test, healthcheck, Makefile an toàn.
- **Exit:** clone `main` thấy bản mới; CI xanh; `make smoke` pass.

### Phase 1 - Modular hóa và contract (đã xong)

- `packages/contracts`: snapshot OpenAPI Tier 1/Tier 3 + 4 JSON Schema
  (audit, order event, workflow transition, file metadata); test so snapshot
  với spec hiện tại, cập nhật bằng `UPDATE_CONTRACTS=1`.
- `libs/core` và `libs/oms`: barrel boundary công khai; module giữ nguyên vị
  trí để tránh refactor lớn.
- `dependency-cruiser` rule `core-no-oms`: 302 module, 0 vi phạm; CI chạy
  `npm run lint:deps`.
- `APP_MODE=all|core|oms` qua `main.ts`/`bootstrap.ts`; `main.core`/`main.oms`
  vẫn giữ cho compose/K8s; HTTPS/TLS dùng chung.
- Schema `core`/`oms` đã tách từ Phase 2; role DB riêng đã xong (2b.1).
- **Đã kiểm:** `APP_MODE=core` và `APP_MODE=oms` health 200 từ cùng image;
  contract snapshot khớp; `depcruise` 302 module/0 vi phạm; full test
  87 suite/810 test pass (số liệu lúc hoàn thành phase; hiện tại
  102 suite/1108 test).
- **Exit:** cùng codebase chạy được core không OMS và OMS; test cũ pass.

### Phase 2a - Tách schema dữ liệu (đã xong)

- Migration 031 chuyển bảng lõi sang schema `core`.
- `core-api` chạy `DB_SEARCH_PATH=core,oms,public`; `oms-api` chạy
  `oms,core,public`; migration luôn chạy với `public`.
- **Exit:** tạo đơn thật ghi `public.orders` + `core.audit_log` +
  `core.workflow_instances`; smoke/API test pass.

### Phase 2b.1 - Tách quyền DB và chủ sở hữu migration (đã xong)

- `ordertower_app` (core-api) sở hữu schema/migration + RLS.
- `ordertower_oms` (oms-api) chỉ DML trên `core`+`oms`+`public`, không DDL.
- `oms-api` đặt `DB_APP_ROLE=oms`, `DB_RUN_MIGRATIONS=false`, chờ schema/RLS
  sẵn sàng trước khi phục vụ; `make db-roles` tạo/cập nhật role trên volume
  cũ.
- **Exit:** OMS không thể `CREATE TABLE`; tạo đơn thật vẫn ghi orders +
  `core.audit_log`/`core.workflow_instances`.

### Phase 2b.2 - Tách schema OMS khỏi `public` (đã xong)

- Migration 032 chuyển bảng OMS sang schema `oms`; 033 cấp quyền DML cho
  role `ordertower_oms` trên schema mới.
- `public` chỉ còn `schema_migrations`; `oms-api` dùng
  `DB_SEARCH_PATH=oms,core,public`; `core-api` dùng
  `core,oms,public`.
- **Exit:** OMS đọc/ghi `oms.orders`; core ghi `core.audit_log`; đơn thật
  vẫn tạo được; `CREATE TABLE` bằng role OMS bị từ chối.

### Phase 2b.3 - Audit outbox + CoreClient (đã xong)

- OMS ghi audit vào `oms.audit_outbox` trong transaction nghiệp vụ
  (`AUDIT_MODE=outbox`); publisher 5s gọi HTTP `POST /api/audit/ingest`
  sang core, core append `audit_log`.
- `source_event_id` + unique index chống trùng; OMS dùng id âm để tránh
  trùng id outbox core; `INTERNAL_API_TOKEN` bảo vệ endpoint ingest.
- Payload mang `tenantId`; core chạy lại tenant context trước khi append.
- **Đã xong:** audit outbox OMS, CoreClient audit ingest, internal token,
  idempotency, retry/dead-letter.

### Phase 2b.4 - Notifications qua CoreClient (đã xong)

- OMS dùng `HttpNotificationsService` khi `NOTIFICATIONS_MODE=http`.
- Core mở `/api/notifications/internal/*` (ingest/list/all/read/read-all)
  bằng internal token; OMS không đọc/ghi trực tiếp `core.notifications`.
- **Đã xong:** list/create/read/read-all qua HTTP, tenant context, 401 khi
  thiếu token.
- **Còn lại:** CoreClient cho workflow; tách database core/oms;
  core không chạy migration OMS.

### Phase 2b.6 - Approvals qua CoreClient (đã xong)

- OMS dùng `HttpApprovalsService` khi `APPROVALS_MODE=http`.
- Core mở `/api/approvals/internal/*` (request/get/list/approve/reject/
  mark-applied) bằng internal token; OMS không đọc/ghi trực tiếp
  `core.approvals`.
- **Đã xong:** request/list/get/decide/mark-applied qua HTTP, caller +
  tenant context, 401 khi thiếu token.
- **Còn lại:** CoreClient cho workflow; tách database core/oms;
  core không chạy migration OMS.

### Phase 2b.7 - Storage qua CoreClient (đã xong)

- OMS dùng `HttpStorageService` khi `STORAGE_MODE=http`.
- Core mở `/api/files/internal/*` (upload/list/get/content/delete/
  proof-photo) bằng internal token; OMS không đọc/ghi trực tiếp
  `core.files`.
- **Đã xong:** upload/get/content/delete/proof-photo qua HTTP, base64 cho
  file nhỏ, ClamAV/S3 do core xử lý.
- **Còn lại:** CoreClient cho workflow; tách database core/oms; core không
  chạy migration OMS.

### Phase 2b.8 - Workflow instance qua CoreClient (đã xong một phần)

- OMS dùng `HttpWorkflowInstanceService` khi `WORKFLOW_MODE=http`.
- Core mở `/api/workflow/internal/instances/*` (start/transition/get/find/
  list/suspend/resume/terminate) bằng internal token.
- OMS không còn import `CoreModule` tổng; chỉ dùng Auth/Tenant/
  Observability + các module nghiệp vụ.
- **Đã xong:** start/transition/get/find/list qua HTTP; order `DH-1027`
  tạo `WF-1139` ở core, chuyển trạng thái đồng bộ.
- **Còn lại:** workflow deployment/version store, audit read; saga/outbox
  cho order + workflow; tách database và migration per schema.

### Phase 2b.9 - ID counters + order outbox sang OMS (đã xong)

- Migration 037 tạo `oms.id_counters` và seed DH/LS/archive từ dữ liệu hiện
  có; OMS không ghi `core.id_counters`.
- Migration 038 tạo `oms.outbox_events` (không RLS cho relay nền); order
  event của OMS không còn ghi core.
- **Đã xong:** đơn `DH-1028` dùng counter OMS; order event nằm ở
  `oms.outbox_events`; `core.outbox_events` không có event mới.
- **Còn lại:** workflow deployment/version store, audit read; saga
  order + workflow; tách database + migration per schema.

### Phase 2b.10 - Audit read + workflow version + SLA qua CoreClient (đã xong)

- Audit read của OMS dùng `/api/audit/internal/{list,verify}`; không đọc
  trực tiếp `core.audit_log`.
- Workflow active version dùng `HttpWorkflowVersionStore` +
  `/api/workflow/internal/instances/versions/*`.
- Automation SLA scan dùng `WorkflowInstanceService` (HTTP) + orders OMS,
  không join trực tiếp `core.workflow_instances`.
- **Đã xong:** OMS không còn đọc/ghi dữ liệu bảng core; OMS audit list qua
  HTTP trả 1501 bản ghi.
- **Còn lại:** core vẫn đọc `oms.orders`/`oms.shipments` cho workflow task/
  storage; tách database + migration per schema; saga order + workflow.

### Phase 2b.11 - OmsClient ngược cho core -> OMS (đã xong)

- OMS mở `/api/internal/orders/{exists,deadlines,driver-ids,driver-owns}`
  bằng internal token.
- Core dùng `OmsClientService` cho workflow task và storage; không query
  chéo schema `oms` nữa.
- **Đã xong:** upload `F-1013` qua core vẫn kiểm tra order OMS; workflow
  tasks trả 200; OMS không đọc core, core không query OMS.
- **Còn lại:** (đã xử lý ở Phase 2b.13) tách database vật lý + migration per
  schema; compensation bền vững.

### Phase 2b.12 - Saga-lite bù trừ order + workflow (đã xong một phần)

- `WorkflowInstanceService.revertTransition` + endpoint `/revert` để lùi
  đúng một bước khi OMS không lưu được order.
- OrdersService bù trừ:
  - transaction tạo order lỗi sau khi core đã tạo instance -> terminate
    instance;
  - transaction transition lỗi sau khi core đã chuyển -> revert transition.
- Chỉ bật khi `WORKFLOW_MODE=http`; lỗi bù trừ được log, không che lỗi gốc.
- **Đã xong:** đơn `DH-1030` tạo/transition bình thường; revert endpoint
  sẵn sàng.
- **Còn lại:** outbox/saga bền vững (retry qua restart), tách database vật
  lý + migration per schema.

### Phase 2b.13 - Compensation bền vững + tách database vật lý (đã xong)

- Migration 039 tạo `oms.workflow_compensations`; `WorkflowCompensationService`
  ghi hành động terminate/revert trong cùng catch của OrdersService, scheduler
  5s xử lý, backoff 10s->300s, dead sau 5 lần. Enqueue lỗi thì fallback gọi
  trực tiếp.
- Tách database: `ordertower_core` (Tier 1) và `ordertower_oms` (Tier 3);
  baseline schema riêng trong `infra/postgres/init/baseline/`.
- `db-migrate` chạy migration/RLS một lần cho từng DB; `DB_MIGRATION_SCOPE`
  lọc migration core/oms; API đặt `DB_RUN_MIGRATIONS=false` và chờ schema.
- `make db-split` tách volume cũ, giữ `ordertower` làm backup; role
  `ordertower_oms` mất CONNECT vào DB core, chỉ DML trên schema `oms`.
- **Đã xong:** `DH-1031` tạo/transition qua hai DB; compensation probe
  `WF-999998` được scheduler xử lý; core không còn schema `oms`, OMS không
  còn schema `core`.
- **Còn lại:** app workspace riêng (Phase 4).

### Phase 2b - Tách deployable và dữ liệu hoàn toàn

- `services/api` (`main.core.ts`/`main.oms.ts`); Dockerfile/compose riêng.
- APISIX route `/api/core/*`, `/api/oms/*`.
- OMS gọi core qua HTTP/outbox; idempotency; retry/dead-letter.
- Contract test; OpenAPI core public/OMS protected.
- Tách database core/oms; core không chạy migration OMS.
- **Exit:** dừng OMS, core vẫn chạy; workspace vẫn đọc core; OMS không truy
  cập DB core.

### Phase 3 - Hoàn thiện Tier 1 (2-3 tuần)

- Keycloak client/service account/MFA/tenant.
- APISIX/WAF/TLS/mTLS/rate limit/health.
- PostgREST read-only views + RLS + OpenAPI.
- SeaweedFS/ClamAV metadata/version/signed URL/retention.
- BPMN engine + task/SLA/approval/delegation; designer.
- Audit/WORM, notification, outbox, search, metrics, OpenBao.
- **Exit:** 4 dịch vụ lõi demo được; test bảo mật/PII pass.

### Phase 3a - Audit WORM + tra cứu audit (đã xong)

- Migration 040 thêm trigger chặn UPDATE/DELETE/TRUNCATE trên
  `core.audit_log` (append-only) và index theo thời gian/actor/action/order.
- `AuditService.search` + `GET /api/audit/search` hỗ trợ q, actor, action,
  orderId, from/to, limit/offset; OMS gọi qua `CoreClient.searchAudit` ->
  `/api/audit/internal/search`, không đọc bảng core.
- **Đã xong:** sửa/xóa audit trực tiếp bị DB từ chối; tìm `DH-1031` trả
  đúng total/items; from sai trả 400.
- **Còn lại:** BPMN designer, PostgREST, storage signed URL/retention,
  Keycloak service account/token exchange, WORM off-site.

### Phase 3b - Storage signed URL + retention (đã xong)

- `ObjectStorage.presignGet` + `S3_PUBLIC_ENDPOINT`: API ký URL tải ngắn hạn
  (30-3600s) để trình duyệt tải trực tiếp từ SeaweedFS/S3.
- `GET /api/files/:id/download-url?expires=...`; OMS gọi qua
  `CoreClient.fileDownloadUrl` -> `/api/files/internal/download-url`.
- `StorageRetentionScheduler` (chỉ core, tắt khi `FILE_RETENTION_DAYS=0`):
  quét file cũ, xóa mềm metadata + xóa object, ghi audit
  `file.retention_deleted`.
- **Đã xong:** ký URL `F-1013` trả 200, GET object trả `image/png`; retention
  unit test xóa file cũ/giữ file mới.
- **Còn lại:** BPMN designer, PostgREST, Keycloak service account/token
  exchange, WORM off-site.

### Phase 3c - BPMN 2.0 export + designer view (MVP, đã xong)

- `BpmnService` chuyển definition JSON <-> BPMN 2.0 XML (startEvent/userTask/
  endEvent + sequenceFlow; role/guard trong documentation).
- `GET /api/workflow/definitions/:id/versions/:version/bpmn` trả XML;
  `POST /api/workflow/definitions/bpmn/preview` (admin/manager) parse BPMN
  thành definition JSON trước khi tạo version.
- Web `/workspace/processes`: xem luồng active, bảng chuyển, tải `.bpmn`.
- **Đã xong:** export `order-flow` v1 dài 4.076 ký tự, có startEvent/
  sequenceFlow; round-trip test giữ states/transitions/guards/approvals.
- **Còn lại:** persist BPMN import thành version mới + engine chạy BPMN;
  PostgREST; Keycloak service account/token exchange; WORM off-site.

### Phase 3d - BPMN import persist + đồng bộ OMS (đã xong)

- Migration 041 tạo `core.workflow_definitions` và
  `oms.workflow_definitions`; `WorkflowService` nạp definition DB khi
  bootstrap, chọn fallback nếu chưa có active.
- `POST /api/workflow/definitions/bpmn/import` (admin/manager) parse BPMN,
  tự chọn version số kế tiếp nếu `draft`, lưu DB, đăng ký runtime và audit.
- Core đồng bộ definition mới + version active sang OMS qua
  `OmsClient` -> `/api/internal/workflow/definitions/{import,active}`.
- **Đã xong:** OMS import `order-flow` v3 qua internal token, active v3 trả
  definition v3, export BPMN v3 200; đã dọn dữ liệu test.
- **Còn lại:** BPMN runtime thật (thay state machine JSON), PostgREST,
  Keycloak service account/token exchange, WORM off-site.

### Phase 3e - PostgREST read-only views (đã xong)

- Migration 042 tạo schema `api` + view tổng hợp không PII:
  core `workflow_summary`, `audit_recent`, `approval_summary`, `file_summary`;
  OMS `order_summary`, `inventory_status`, `shipment_summary`.
- Role `ordertower_read` chỉ SELECT trên schema `api`, không USAGE schema
  `core`/`oms`; PostgREST chạy loopback `:3004`/`:3005`.
- **Đã xong:** `workflow_summary`/`order_summary` trả JSON; POST vào view bị
  từ chối quyền; smoke có 2 check PostgREST.
- **Còn lại:** JWT/RLS theo tenant cho PostgREST, route qua APISIX, BPMN
  runtime thật, Keycloak service account/token exchange, WORM off-site.

### Phase 3f - Keycloak service account + token exchange (đã xong một phần)

- Thêm client confidential `ordertower-service`:
  - `serviceAccountsEnabled=true`, không bật browser/direct grant;
  - secret `ORDERTOWER_SERVICE_CLIENT_SECRET`;
  - audience mapper sang `ordertower-web`.
- Bật feature `token-exchange` của Keycloak 26.
- `make keycloak-service-role` gán role `dispatcher` cho service account
  (realm import không tự gán client role).
- **Đã xong:** client_credentials token có `azp=ordertower-service`,
  `aud=ordertower-web`, `resource_access.ordertower-web.roles=["dispatcher"]`;
  gọi `/api/orders` bằng service token trả 200.
- **Đã xong:** standard token exchange V2 (`standard.token.exchange.enabled`)
  đổi service token sang token audience `ordertower-web`; gọi `/api/orders`
  bằng token exchange trả 200.
- **Còn lại:** PostgREST JWT/RLS, BPMN runtime thật, WORM off-site.

### Phase 3g - Keycloak user admin API (đã xong)

- Service account được cấp role `realm-management` `view-users`,
  `query-users`, `manage-users` qua `make keycloak-service-role`.
- Module `admin-users` (core-api) dùng service token để gọi Keycloak Admin:
  - `GET /api/admin/users?search=&first=&max=`
  - `GET /api/admin/users/:id/roles`
  - `POST /api/admin/users/:id/roles` (gán client role)
  - `DELETE /api/admin/users/:id/roles/:role` (gỡ client role)
- Chỉ vai `Quản trị viên`; service token được cache đến gần hết hạn.
- **Đã xong:** list 5 user demo, đọc role `demo.admin` = `admin`; gỡ role
  `admin` khỏi service account thì gọi admin API trả 403, token còn
  `dispatcher`.
- **Còn lại:** PostgREST JWT/RLS, BPMN runtime thật, WORM off-site.

### Phase 3h - PostgREST qua APISIX + tenant RLS (đã xong)

- APISIX thêm route `/api/auto/core/*` và `/api/auto/oms/*`:
  xác thực JWT bằng `openid-connect`, chuyển userinfo (base64 JSON) qua
  `X-Userinfo`, bỏ `Authorization` trước PostgREST.
- Migration 043 thêm `api.set_tenant()` pre-request: đọc `X-Userinfo`,
  set `app.tenant_id` trong transaction; view lọc `tenant_id` theo claim.
- **Đã xong:** không token qua APISIX trả 401; token hợp lệ trả 200;
  `X-Userinfo tenant-z` trả rỗng, không header trả tenant default.
- **Còn lại:** BPMN runtime thật, WORM off-site.

### Phase 3i - Audit checkpoint WORM off-site lite (đã xong)

- Migration 044 tạo `core.audit_checkpoints` append-only (trigger chặn
  UPDATE/DELETE).
- `AuditCheckpointService` ghi JSON `{seq,hash,checked,at,createdBy}` lên
  object storage (SeaweedFS/S3), lưu object key vào DB.
- `AuditCheckpointScheduler` chạy định kỳ ở core
  (`AUDIT_CHECKPOINT_ENABLED`, `AUDIT_CHECKPOINT_INTERVAL_MS`).
- API: `GET/POST /api/audit/checkpoints`,
  `GET /api/audit/checkpoints/:id/verify` (admin/manager).
- **Đã xong:** checkpoint #1 seq=1511, checked=1511; verify trả
  `valid=true`, object khớp và chain hợp lệ.
- **Còn lại:** BPMN runtime thật, sink WORM thật (object lock/ImmuDB),
  PostgREST write API.

### Phase 3j - Uỷ quyền task workflow (đã xong)

- Migration 045 tạo `core.workflow_task_delegations` (lịch sử, revoke mềm).
- API: `GET /api/workflow/tasks/delegations`,
  `POST /api/workflow/tasks/:instanceId/delegate`,
  `DELETE /api/workflow/tasks/delegations/:id`.
- Chỉ người có vai xử lý trạng thái hiện tại mới được uỷ quyền; target
  được kiểm tra có vai tương ứng qua Keycloak Admin API.
- Task inbox trả `delegatedFrom` cho người nhận uỷ quyền; audit
  `workflow.task.delegated` / `workflow.task.delegation.revoked`.
- **Đã xong:** unit test uỷ quyền cùng vai, task inbox, thu hồi + audit;
  migration 045 đã áp dụng.
- **Còn lại:** BPMN runtime thật (thay state machine JSON), storage
  versioning, WORM thật, TLS/mTLS, test bảo mật/PII.

### Phase 3k - BPMN runtime thật (đã xong)

- Thêm dependency `bpmn-engine`; runtime song song với state machine JSON.
- Migration 046 tạo `core.bpmn_runtime_instances` (state JSONB + tasks).
- API: `POST /api/workflow/bpmn/runtime/instances`,
  `GET .../:id`, `POST .../:id/tasks/:taskId/complete`.
- State engine được serialize/recover qua restart; userTask signal để đi
  tiếp; task list lấy từ `execution.getPostponed()`.
- **Đã xong:** start `order-flow` dừng ở task "Đã kiểm tra"; complete
  chuyển sang task "Chờ kho"; get trả `running`/`DH-9201`; đã dọn instance
  test.
- **Còn lại:** WORM replica/object lock, TLS/mTLS, test bảo mật/PII.

### Phase 3l - Storage versioning (đã xong)

- Migration 047 thêm `document_id`, `version`, `is_current` vào `core.files`;
  backfill file cũ thành document riêng version 1.
- Upload có `documentId` tạo version kế tiếp, đánh dấu bản cũ không còn
  current; upload không có `documentId` tạo tài liệu mới.
- API list hỗ trợ `documentId` + `latestOnly`; metadata trả
  `documentId/version/isCurrent`; OMS dùng CoreClient như cũ.
- **Đã xong:** upload `F-1014` là version 2 của `F-1013`, bản 1 thành
  `is_current=false`, bản 2 `true`; đã dọn dữ liệu test.
- **Còn lại:** object lock thật/replication vùng độc lập, TLS production
  (cert-manager/CA thật), test bảo mật/PII.

### Phase 3m - WORM replica + object lock (đã xong một phần)

- Migration 048 thêm `sha256` + `replica_key` cho `core.audit_checkpoints`.
- `AuditCheckpointSink` ghi primary + replica bucket/endpoint cấu hình qua
  `AUDIT_CHECKPOINT_S3_BUCKET` + `AUDIT_REPLICA_S3_*` (credential/region
  replica có thể tách riêng); verify so hash primary/replica.
- `AUDIT_WORM_OBJECT_LOCK=true` gửi Object Lock COMPLIANCE với retention
  `AUDIT_WORM_RETENTION_DAYS` nếu bucket S3 hỗ trợ.
- **Đã xong:** checkpoint #7 seq=1512 có sha256 + replica key; verify
  `valid=true`; bucket replica được tạo tự động.
- **Còn lại:** object lock thật trên storage hỗ trợ (SeaweedFS local chưa
  bật), replication sang vùng/account độc lập.

### Phase 3n - TLS/mTLS nội bộ + OpenBao production-like (đã xong một phần)

- Overlay `compose.tls.yaml`: APISIX HTTPS `:9443`; core-api/oms-api HTTPS
  bắt buộc client cert; Caddy WAF và OMS->core (undici Agent) trình client
  cert; Prometheus scrape HTTPS + mTLS.
- `scripts/gen-dev-certs.sh` sinh CA/cert; `gen-apisix-tls-config.sh` ghép
  `ssls` cho APISIX; cert/private key đã gitignore.
- OpenBao: Raft storage, TLS, AppRole `ordertower-api`, audit file
  declarative, init/unseal script; entrypoint API hỗ trợ AppRole + CA/client
  cert, fallback env khi tắt.
- **Đã kiểm:** `make tls-smoke` 8/8 đạt (APISIX 9443, core/oms mTLS, từ chối
  client không cert, OpenBao health + AppRole, 401); smoke HTTP đạt với
  `SMOKE_SKIP_DIRECT=1`; OMS->core internal notifications trả 201 qua mTLS.
- **Còn lại:** cert-manager/CA thật, Keycloak/web sau TLS ingress, Postgres
  TLS verify client, secret mount thay volume demo.

### Phase 3o - Bộ test bảo mật/PII (đã xong)

- Thêm `auth.guard.spec.ts` (endpoint public, thiếu token/Bearer rỗng, token
  sai, token hợp lệ gắn user) và `internal-token.guard.spec.ts` (503 thiếu
  env, 401 thiếu/sai/khác độ dài, header dạng mảng).
- Nhóm test bảo mật/PII gồm: auth guard, internal token, roles guard, PII
  address, public tracking, assistant redaction/guard, tenant RLS, TLS helper.
- **Đã kiểm:** 7 test mới pass; full suite 85/804 test pass (số liệu lúc
  hoàn thành phase; hiện tại 102 suite/1108 test); smoke và TLS smoke đạt.
- **Còn lại:** DAST/pen-test độc lập, test tải/rate limit, audit định kỳ.

### Phase 4 - Tier 2 Workspace (đã xong)

- UI Tier 2 nằm trong `apps/web` (`:3000`, route `/workspace/*`); sidebar
  accordion `Tier 2 - H/P/D/I`, mỗi nhóm mở ra tab con.
- `apps/workspace`/`apps/oms` là app tách rời tùy chọn, tái dùng
  page/component `apps/web` qua `experimental.externalDir`; không chạy mặc
  định trong compose.
- `InsightModule`/`insight-api` (`:3008`) tách BI/catalog/archive/assistant/
  telemetry khỏi OMS; workspace và OMS gọi qua APISIX/WAF.
- H: My Work, notification, drive, wiki, calendar.
- P: approval center, BPMN processes, e-Office documents, form designer,
  Kanban task.
- D: BI/DX-Score, cold data, lineage, quality, catalog, map phủ địa lý +
  bản đồ telemetry đội xe; PostGIS/WebGIS backend thật còn ở Phase 5.
- I: assistant, search hợp nhất, agent registry, OCR ảnh/PDF (tesseract).
- Flagship e-Office + notification + audit + AI + lineage có sẵn.
- **Đã kiểm:** workspace typecheck/lint/build pass; forms/OCR/kanban/map
  render 200 với token; forms API tạo/publish/submit OK; OCR trả text;
  smoke workspace 307; web/workspace build pass.
- **Exit:** web `:3000` chạy cả Tier 2 H-P-D-I và Tier 3 OMS; flagship pass.
  Còn PostGIS/WebGIS backend thật.
- **Rút gọn 04/12/2026 (PR #216):** Tier 2 chỉ còn Tổng quan + 4 trang (Việc
  của tôi, Phê duyệt, Phân tích, Trợ lý AI); sidebar 20 mục, 2 nhóm chức
  năng, không ghi nhãn Tier/H-P-D-I. Các trang drive/wiki/calendar/
  notifications/forms/kanban/search/agents/ocr/map/catalog/cold-data đã cắt
  khỏi workspace; mô tả H/P/D/I chi tiết ở trên là phạm vi trước khi rút
  gọn, xem `docs/architecture.md` mục 6 để biết trạng thái hiện tại.

### Phase 5 - Bốn nguyên lý (đã xong phần lớn)

- (i) Archive/purge/retention + Parquet cold query + lineage; DuckDB CLI
  trong API image + `/api/archive/orders/duckdb`.
- (ii) HTTP telemetry/twin/NGSI-LD; MQTT Mosquitto + subscriber, PostGIS
  `geom Point(4326)`/GIST, `/api/telemetry/map` GeoJSON + bản đồ đội xe.
- (iii) Catalog, quality rules, data contract (`packages/contracts`) và
  lineage BI.
- (iv) TLS profile, PKI 2 tầng (`scripts/gen-pki.sh`), OpenBao
  production-like, NetworkPolicy, PII, ArgoCD; manifest Velero/pgBackRest/
  cert-manager; `restore-drill.sh` pass + workflow `dr-drill.yml`.
- **Exit:** (i)-(iii) có demo/test; (iv) có manifest + drill local. Còn áp
  dụng CA/Velero/pgBackRest trên cluster thật và DR drill định kỳ.
- **Exit:** mỗi nguyên lý có demo script + test + số liệu.

### Phase 6 - PoF và release (1 tuần)

- License/SPDX/third-party notices/full texts; SBOM npm+container+platform.
- CI build/test/scan; release SemVer, tag, artifact, checksum, image digest.
- README/architecture/ADR/CHANGELOG/API docs/runbook/bug tracker.
- **Exit:** đối chiếu PoF từng tiêu chí với bằng chứng (checklist mục 6 +
  `docs/olp-2026-mapping.md` mục 6); release `v1.0.0`.

### Phase 7 - Demo và hardening (1 tuần)

- Runbook 15 phút; slide; video; public URL; fallback.
- E2E, security, performance, accessibility; dry run 3 lần.
- **Exit:** demo không lỗi; Q&A chuẩn bị.

## 3. Parallel workstreams

| Workstream | Phụ trách | Deliverable |
|---|---|---|
| Platform/core | Backend | core-api, identity, gateway, data, workflow |
| OMS | Backend | oms-api, schema oms, integration |
| Workspace | Frontend | H/P/D/I, e-Office, BI, assistant |
| Data/AI | Data/AI | archive, lineage, catalog, RAG, OCR |
| Security/GitOps | DevOps | TLS, OpenBao, NetworkPolicy, ArgoCD, DR |
| Docs/Demo | PO/QA | PoF, runbook, slide, video, release |

## 4. Test strategy

- **Unit**: service/store/hash/guard; chạy nhanh mỗi PR.
- **Integration**: app + Postgres (pg-mem hoặc testcontainers); outbox,
  workflow, RLS.
- **Contract**: OpenAPI core/oms; consumer test.
- **E2E**: Playwright cho login, workspace flagship, OMS end-to-end.
- **Security**: RLS 2 tenant, 401/403, WAF SQLi/XSS, EICAR, rate limit,
  secret scan, dependency scan.
- **Performance**: smoke load 100/500 req; p95; DB index.
- **Accessibility**: axe cho workspace/OMS.
- **PoF**: `reuse lint`, license scan, SBOM, clean clone build.

## 5. CI/CD

- PR: reuse, API typecheck/build/unit, web typecheck/lint/build, compose,
  contract test.
- Nightly: full integration/E2E, security scan, SBOM diff.
- Release: build images, sign/scan, push, update GitOps, tag, artifact.
- Branch protection: main requires PR + CI + review.

## 6. PoF checklist

- [ ] LICENSE/NOTICE/THIRD_PARTY_NOTICES; SPDX từng file.
- [ ] `LICENSES/` đủ bản toàn văn; `reuse lint` pass.
- [ ] SBOM CycloneDX cho npm, container, platform.
- [ ] GitHub public; `main` mới nhất; issue/PR template; SECURITY.
- [ ] Dockerfile/Makefile/compose; CI build; clean clone test.
- [ ] README 3 tầng; architecture; ADR; CHANGELOG; API docs; runbook.
- [ ] Release SemVer + checksum + image digest.
- [ ] Không dùng BSL/SSPL/RSAL; copyleft chạy service riêng, có notice.

## 7. Demo checklist

- [ ] Reset seed; `make smoke` pass.
- [ ] Keycloak/ClamAV pre-warm.
- [ ] MFA account sẵn sàng hoặc dùng tài khoản không MFA cho luồng chính.
- [ ] AI provider hoạt động; fallback luật đã thử.
- [ ] Public URL hoặc video; tài khoản demo.
- [ ] Slide + sơ đồ + screenshot.
- [ ] Dry run 3 lần, bấm giờ 15 phút.
- [ ] Q&A: 3 tầng, 4 dịch vụ, 4 nguyên lý, PoF, giới hạn.

## 8. Rủi ro và giảm thiểu

| Rủi ro | Mức | Giảm thiểu |
|---|---|---|
| Tách DB gây lỗi giao dịch | Cao | Outbox/saga; giữ order flow trong OMS; test hồi quy |
| BPMN migration phá luồng | Cao | Chạy song song; adapter; feature flag |
| Thiếu license third-party | Trung bình | SBOM/scan; danh sách image; review trước khi thêm |
| Demo quá tải | Trung bình | Reset/pre-warm/video; fallback luật |
| Scope creep | Cao | Bám M1-M10; S1-S10 chỉ sau Must |
| Overclaim | Trung bình | Ghi rõ "lite"; slide có mục Giới hạn |

## 9. Definition of Done toàn dự án

- 3 tầng chạy độc lập; core headless; workspace H-P-D-I thực chất.
- 4 dịch vụ lõi + 4 nguyên lý có demo/test.
- PoF đầy đủ; release `v1.0.0`.
- Demo 15 phút + slide + video + public URL.
- `docker compose up -d --build` từ clone sạch; `make smoke` pass.
- Không còn tài liệu nói "2 tầng", "14 migration", "7 dịch vụ", "AI chưa có".
