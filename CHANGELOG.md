<!-- SPDX-License-Identifier: Apache-2.0 -->
# Changelog

## [1.1.0] - 2026-12-09

### Added

- Nút "Tạo đơn" trên thanh topbar mở thẳng hộp thoại tạo đơn thật (PR #231); thẻ Ticket và Hệ thống trên trang Tổng quan.

### Changed

- Thiết kế lại sidebar và trang Tổng quan (PR #231): sidebar 19 mục (bỏ tab Trợ lý AI, PR #232), "Việc của tôi" lên đầu, KPI có sparkline, biểu đồ doanh thu/trạng thái/kênh/tồn kho và radar DX-Score đều tính từ dữ liệu thật, không dùng số mẫu bịa.
- Viết lại text mô tả/kỹ thuật trên giao diện thành tiếng Việt nghiệp vụ, ẩn nhãn "seed" (PR #231).
- Chatbot trợ lý AI chỉ còn Quản trị viên, Quản lý, Điều phối viên (06e6993).
- Xóa theo dõi đơn hàng công khai và vai Khách hàng mô phỏng (78c467c): còn 6 vai, demo còn 17 tài khoản; bỏ endpoint `GET /api/public/tracking` và trang `/tracking`.
- Xóa 4 dịch vụ chỉ chạy khi bật profile (78c467c): `openbao`, `openbao-init`, `prometheus`, `grafana`; stack mặc định còn 14 service, không còn profile `secrets`/`observability`.

## [1.0.0] - 2026-12-06

### Added

- Việc của tôi theo từng account (PR #218): workflow task chỉ hiện đơn đã giao cho mình; ticket chỉ hiện khi mình xử lý/mình tạo/chờ mình duyệt; phê duyệt chỉ hiện với Quản lý/Quản trị viên; Điều phối viên gộp thành 1 dòng "Cần điều phối - N đơn chờ điều xe"; màn Tài xế ẩn với mọi vai trừ tài xế; phân trang 6/trang.
- Workflow mặc định v3 trên DB mới (PR #217): migration 057 ghi version active cho `order-flow`; WAF route `/api/automation*` về insight-api.

### Changed

- Rút gọn Tier 2 (PR #216): workspace còn trang Tổng quan + 4 trang (Việc của tôi, Phê duyệt, Phân tích, Trợ lý AI); sidebar 20 mục gom theo chức năng; Docker tách profile `secrets` (OpenBao) và `observability` (Prometheus, Grafana), mặc định 14 service; thông báo gộp vào Việc của tôi; bỏ trang OCR khỏi workspace và bỏ nhãn Tier/H-P-D-I.
- README viết lại thành hướng dẫn cài đặt từng bước cho người mới (PR #223): phân loại biến `.env`, `make build`/`make up-build`/`make smoke`, xử lý sự cố thường gặp; runbook demo đồng bộ với workspace hiện tại; `.env.example` sửa endpoint replica audit thành `seaweedfs:8333`.
- README viết gọn từ 553 xuống 484 dòng (PR #225), giữ nguyên toàn bộ lệnh và thứ tự bước cài đặt.

### Fixed

- Migration 057 (PR #220, #222): header comment `//` thành `--` cho Postgres; giá trị version `'v3'` thành `'3'` khớp key definition trong `order-flow.v3.json`, DB mới chạy đúng v3 thay vì lùi về v1.
- Docker và khởi động (PR #211, #214, #215): Postgres/PostGIS đồng minor version; healthcheck Postgres qua TCP; tăng timeout khởi động lạnh cho Keycloak và oms-api.
- Audit và tồn kho (PR #212, #213): serialize audit append tránh trùng seq khi ghi đồng thời; áp ticket đã duyệt thì trả lại tồn kho đúng (hủy trước đóng gói chỉ trả phần giữ, hủy sau đóng gói và hoàn hàng cộng lại stock).
- Seed giữ hàng lúc tạo đơn (PR #219): đơn mẫu giữ hàng từ lúc tạo, hết lỗi thiếu tồn kho lúc đóng gói; giảm số lượng một số dòng đơn lịch sử chưa đóng gói cho khớp tồn kho.
- Bảo mật (PR #221): tắt tự đăng ký Keycloak; gắn `@Roles` cho các endpoint còn thiếu; WAF đưa `/api/forms`, `/api/ocr`, `/api/admin` về core-api và chặn `/api/internal/*` từ ngoài.
- Giấy phép: khai riêng `address-legacy-map.json` trong `REUSE.toml` (dữ liệu địa giới nhà nước + Wikipedia, xem `LICENSES/LicenseRef-Bando-Wikipedia-Data.txt`); khai riêng 2 tệp danh mục hành chính `address-gazetteer.json` và `address-gazetteer-2025.ts` theo Quyết định 19/2025/QĐ-TTg của Cục Thống kê (xem `LICENSES/LicenseRef-GSO-QD19-2025.txt`); bổ sung khai báo PostGIS, bpmn-engine, DuckDB CLI, Poppler, Tesseract, pgBackRest, caniuse-lite, axe-core, argparse và mục dịch vụ bên ngoài; ghim image ClamAV `1.5.5` thay cho tag `stable`, ghi đúng `GPL-2.0-only` (đã xác minh từ header nguồn ClamAV); ghi công "© OpenStreetMap contributors" trên màn tài xế và fleet-twin.

## [0.2.0] - 2026-12-03

### Added

- Tier 2 H: `GET /api/my-work` gom workflow task/approval/ticket/assignment/
  BI/shipment theo vai; UI `/workspace/my-work` dùng endpoint mới, có counts
  và filter theo loại.
- MFA: script `scripts/keycloak-mfa-qr-reset.sh` reset OTP credential cũ về
  `CONFIGURE_TOTP`; realm JSON gán thêm `CONFIGURE_RECOVERY_AUTHN_CODES` để
  cấu hình recovery codes sau OTP.
- SBOM CycloneDX 1.7 regenerate (API 572, web 362 thành phần) sau khi gỡ
  Leaflet khỏi web app; dọn Leaflet khỏi bảng kê khai giấy phép và SBOM.
- Hợp nhất các cải tiến từ `dev`: ticket approval queue, dispatch waves,
  call stats/CSKH agent status, giữ tồn kho khi tạo đơn và toạ độ giao hàng;
  migration OMS 051-056; sidebar Tier 3 thêm Hàng chờ duyệt ticket, Điều xe
  theo đợt và Việc của tôi (kho).
- UI Tier 2 dùng một web app `:3000`: sidebar có folder
  `Tier 2 — Không gian số H-P-D-I` bọc H/P/D/I; mỗi folder mở độc lập,
  không đóng folder khác; bỏ thanh 19 tab dàn ngang.
  `apps/workspace`/`apps/oms` là app tách rời tùy chọn, không chạy mặc định.
- Sidebar dùng icon cho Tier 2/Tier 3 và từng nhóm H/P/D/I; chuyển
  `Hệ thống` và `Di động và mô phỏng` vào trong folder Tier 3.
- Compose còn 18 service (bỏ `workspace`/`oms-web` khỏi stack mặc định);
  Tier 2 và Tier 3 cùng chạy trong `web` `:3000`.
- Workspace Tier 2 `/workspace` gom 4 không gian H-P-D-I, menu sidebar tách
  `Tier 2 · H-P-D-I` và `Tier 3 · Nghiệp vụ OMS`; các màn Tier 2 chuyển vào
  `/workspace/notifications`, `/workspace/approvals`, `/workspace/analytics`,
  `/workspace/cold-data`, `/workspace/assistant`; thêm `/workspace/my-work`
  (H), `/workspace/documents` (e-Office: upload → ClamAV → approval) và
  `/workspace/catalog` (catalog bảng + quality checks).
- Tách backend thành `core-api` (Tier 1, `main.core.ts`, port 3001) và
  `oms-api` (Tier 3, `main.oms.ts`, port 3002 trong container/3003 host);
  WAF route core/OMS theo path; Core OpenAPI chỉ còn path lõi.
- Migration `031_schema_split.sql` chuyển bảng lõi (workflow, approval,
  audit, files, notification, outbox, id_counters) sang schema `core`.
  Migration `032_oms_schema.sql` chuyển bảng OMS sang schema `oms`;
  `033_oms_grants.sql` cấp quyền DML cho role OMS trên schema mới.
  `public` chỉ còn `schema_migrations`. `core-api` dùng
  `DB_SEARCH_PATH=core,oms,public`, `oms-api` dùng `oms,core,public`;
  migration luôn chạy với `public`.
  Đây là Phase 2a/2b.2; shared kernel in-process và database riêng còn ở
  Phase 2b.
- Tách role DB: `core-api` dùng `ordertower_app` (owner/migration/RLS),
  `oms-api` dùng `ordertower_oms` (DML-only). OMS đặt
  `DB_RUN_MIGRATIONS=false`, chờ schema/RLS sẵn sàng; `make db-roles` tạo
  role trên volume cũ.
- Audit outbox: `AUDIT_MODE=outbox` cho OMS ghi audit vào
  `oms.audit_outbox` trong cùng transaction nghiệp vụ; publisher 5s đẩy
  qua HTTP `POST /api/audit/ingest` sang core, core append `audit_log` với
  `source_event_id` chống trùng. Migration 034–036; internal token
  `INTERNAL_API_TOKEN`.
- CoreClient HTTP tối thiểu (`core-client/`) cho audit ingest, sẵn sàng
  mở rộng workflow/approval/notification/storage.
- Notifications qua CoreClient: OMS đặt `NOTIFICATIONS_MODE=http`, dùng
  `HttpNotificationsService` gọi `/api/notifications/internal/*`; không
  đọc/ghi trực tiếp `core.notifications`.
- Approvals qua CoreClient: OMS đặt `APPROVALS_MODE=http`, dùng
  `HttpApprovalsService` gọi `/api/approvals/internal/*`; không đọc/ghi
  trực tiếp `core.approvals`.
- Storage qua CoreClient: OMS đặt `STORAGE_MODE=http`, dùng
  `HttpStorageService` gọi `/api/files/internal/*`; S3/ClamAV/metadata do
  core xử lý, OMS không đọc/ghi trực tiếp `core.files`.
- Workflow instance qua CoreClient: OMS đặt `WORKFLOW_MODE=http`, dùng
  `HttpWorkflowInstanceService` gọi `/api/workflow/internal/instances/*`;
  OMS bỏ import `CoreModule` tổng.
- ID counters + order outbox của OMS: migration 037 tạo `oms.id_counters`
  (seed DH/LS/archive), 038 tạo `oms.outbox_events`; OMS không ghi
  `core.id_counters`/`core.outbox_events` cho nghiệp vụ mới.
- Audit read + workflow version + SLA: OMS dùng
  `/api/audit/internal/{list,verify}`, `HttpWorkflowVersionStore` và
  `WorkflowInstanceService` HTTP; không đọc trực tiếp `core.audit_log`,
  `core.workflow_active_versions`, `core.workflow_instances` nữa.
- OmsClient ngược: core dùng `OmsClientService` gọi
  `/api/internal/orders/*` cho workflow task/storage; core không query chéo
  schema `oms`, OMS không query chéo schema `core`.
- Saga-lite order + workflow: thêm `revertTransition` nội bộ; OrdersService
  terminate instance nếu tạo order rollback và revert transition nếu lưu
  order lỗi (chỉ khi `WORKFLOW_MODE=http`).
- Hàng đợi bù trừ bền vững: migration 039 tạo `oms.workflow_compensations`;
  `WorkflowCompensationService` + scheduler 5s retry terminate/revert qua
  restart với backoff, dead-letter sau 5 lần; OrdersService ghi hàng đợi
  trước, fallback gọi trực tiếp nếu enqueue lỗi.
- Audit WORM + tra cứu: migration 040 chặn UPDATE/DELETE/TRUNCATE trên
  `core.audit_log`, thêm index thời gian/actor/action/order; `GET
  /api/audit/search` hỗ trợ q/actor/action/orderId/from/to/limit/offset;
  OMS gọi qua `CoreClient.searchAudit` → `/api/audit/internal/search`.
- Storage signed URL + retention: `ObjectStorage.presignGet` dùng
  `@aws-sdk/s3-request-presigner` và `S3_PUBLIC_ENDPOINT`; API
  `GET /api/files/:id/download-url?expires=...` (30–3600s), OMS qua
  CoreClient. `StorageRetentionScheduler` quét `FILE_RETENTION_DAYS`, xóa mềm
  metadata + xóa object, audit `file.retention_deleted`.
- BPMN 2.0 export/preview + designer view: `BpmnService` chuyển definition
  JSON ↔ BPMN XML; endpoint tải `.bpmn` và preview cho admin/manager; web
  `/workspace/processes` xem luồng active, bảng chuyển và tải BPMN.
- BPMN import persist: migration 041 tạo `core.workflow_definitions` +
  `oms.workflow_definitions`; import BPMN tự chọn version kế tiếp, lưu DB,
  đăng ký runtime, audit; core đồng bộ definition và version active sang OMS
  qua internal token. Engine vẫn chạy state machine JSON.
- PostgREST read-only: migration 042 tạo schema `api` + view tổng hợp ở core
  (`workflow_summary`, `audit_recent`, `approval_summary`, `file_summary`) và
  OMS (`order_summary`, `inventory_status`, `shipment_summary`); role
  `ordertower_read` chỉ SELECT; compose thêm `postgrest-core`/`postgrest-oms`
  ở loopback `:3004`/`:3005`; smoke kiểm tra hai view.
- PostgREST qua APISIX + tenant RLS: route `/api/auto/{core,oms}/*` xác thực
  JWT, chuyển `X-Userinfo`; migration 043 thêm `api.set_tenant()` pre-request
  và view lọc `tenant_id`; bỏ Authorization trước PostgREST.
- Audit checkpoint WORM off-site lite: migration 044 tạo
  `core.audit_checkpoints` append-only; scheduler core ghi JSON
  `{seq,hash,checked}` lên S3, API list/create/verify.
- Uỷ quyền task workflow: migration 045 tạo
  `core.workflow_task_delegations`; API delegate/list/revoke, kiểm tra vai
  target qua Keycloak Admin, task inbox trả `delegatedFrom`.
- BPMN runtime thật: thêm `bpmn-engine`; migration 046 tạo
  `core.bpmn_runtime_instances`; API start/get/complete task, serialize state
  qua restart cho definition BPMN.
- Storage versioning: migration 047 thêm `document_id`, `version`,
  `is_current`; upload có `documentId` tạo version mới, list hỗ trợ
  `latestOnly`; metadata trả version hiện tại.
- Audit checkpoint replica + SHA-256: migration 048 thêm `sha256` và
  `replica_key`; sink ghi primary + replica bucket/endpoint cấu hình qua
  `AUDIT_REPLICA_S3_*`, verify so hash cả hai; `AUDIT_WORM_OBJECT_LOCK=true`
  gửi Object Lock COMPLIANCE với `AUDIT_WORM_RETENTION_DAYS` nếu bucket hỗ trợ.
- TLS/mTLS nội bộ: `compose.tls.yaml` bật APISIX HTTPS `:9443`, core-api/
  oms-api HTTPS bắt buộc client cert, Caddy WAF + OMS→core (undici Agent)
  trình client cert, Prometheus scrape mTLS; `scripts/gen-dev-certs.sh` và
  `gen-apisix-tls-config.sh` sinh CA/cert dev (gitignore).
- OpenBao production-like: Raft storage, TLS, AppRole `ordertower-api`,
  audit file declarative, init/unseal script; API entrypoint hỗ trợ AppRole +
  CA/client cert, vẫn fallback env khi tắt OpenBao.
- Bộ test bảo mật/PII: thêm `auth.guard.spec` (public/thiếu token/token sai)
  và `internal-token.guard.spec` (503/401/header mảng); gộp nhóm auth, roles,
  PII, public tracking, assistant redaction/guard, tenant RLS, TLS helper.
- Keycloak service account: client confidential `ordertower-service`
  (client_credentials, audience `ordertower-web`), secret
  `ORDERTOWER_SERVICE_CLIENT_SECRET`; bật standard token exchange V2;
  `make keycloak-service-role` gán role `dispatcher` + realm-management cho
  service account.
- Keycloak user admin API: service account được cấp `view-users`/
  `query-users`/`manage-users`; core-api thêm `/api/admin/users` (list,
  roles, gán/gỡ client role) chỉ cho vai Quản trị viên.
- Tách database vật lý: `ordertower_core` (Tier 1) và `ordertower_oms`
  (Tier 3); baseline schema riêng trong `infra/postgres/init/baseline/`.
  `db-migrate` chạy migration/RLS một lần cho từng DB; core-api/oms-api đặt
  `DB_RUN_MIGRATIONS=false` và chỉ chờ schema. `DB_MIGRATION_SCOPE` lọc
  migration core/oms; role `ordertower_oms` không còn CONNECT vào DB core.
  `make db-split` tách volume cũ, giữ database `ordertower` làm backup.
- Catalog/quality API (`/api/catalog/tables`, `/api/catalog/quality`) và
  UI `/workspace/catalog`; 3 test catalog.
- Bộ tài liệu OLP 2026: `docs/olp-2026-target-architecture.md`,
  `docs/olp-2026-workplan.md`, `docs/olp-2026-mapping.md`,
  `docs/demo-final-runbook.md`; viết lại `docs/architecture.md` theo hiện trạng.
- Phase 1 modular/contract: `packages/contracts` snapshot OpenAPI Tier 1/3 +
  JSON Schema audit/order/workflow/file; `libs/core`/`libs/oms` boundary;
  `dependency-cruiser` rule `core-no-oms`; `APP_MODE=all|core|oms` qua
  `main.ts`/`bootstrap.ts`, dùng chung TLS.
- Phase 4 workspace: `apps/workspace` Next.js riêng cổng 3006, SSO Keycloak,
  ẩn OMS; thêm drive/wiki/calendar/search/map/agents/forms/kanban/OCR;
  migration 049 `core.form_definitions`/`core.form_submissions`; OCR
  tesseract trong API image; compose 20 service; web/workspace
  typecheck/lint/build pass.
- Tách UI Tier 2/Tier 3: `apps/workspace` (3006) chỉ H-P-D-I, `apps/oms`
  (3007) chỉ menu OMS; `apps/web` giữ vai trò all-in-one legacy.
- Tách backend D/I: `InsightModule` + `insight-api` (3008) cho BI/catalog/
  archive/assistant/telemetry; `oms-api` chỉ còn nghiệp vụ OMS; WAF route
  D/I sang insight; compose 20 service.
- Bốn nguyên lý: `scripts/principle-check.sh` + `docs/olp-2026-principles.md`
  kiểm tra archive/DuckDB, MQTT/PostGIS, lineage/audit, service zero-trust.
- Phase 5a: Mosquitto MQTT + subscriber telemetry; Postgres PostGIS
  (`geom Point(4326)`, GIST) + GeoJSON `/api/telemetry/map`; DuckDB CLI +
  `/api/archive/orders/duckdb`; PKI 2 tầng, manifest Velero/pgBackRest/
  cert-manager; `scripts/restore-drill.sh` + workflow `dr-drill.yml`.
- `scripts/smoke-test.sh` + `make smoke` kiểm tra health, gateway, OpenAPI,
  public tracking và protected 401.
- CI jobs: reuse, API typecheck/build/test, web typecheck/lint/build,
  docker build, compose config.
- Healthcheck cho API, Keycloak, web, ClamAV; Makefile `up-build`, `reset`,
  `build`, `logs`, `smoke`.
- PII helper `services/api/src/common/pii.ts`: mask địa chỉ public tracking
  và audit đổi địa chỉ.
- `LICENSES.md` bổ sung thành phần hạ tầng/observability còn thiếu;
  `THIRD_PARTY_NOTICES.md` cho license third-party.
- Bộ test API tăng lên 91 suite / 822 test (thêm PII helper, catalog, audit outbox, notifications/approvals/storage/workflow HTTP, OmsClient, saga-lite, compensation queue, audit search, signed URL/retention, BPMN, contract snapshot, APP_MODE, forms/OCR, MQTT/PostGIS).
- AI gợi ý và duyệt chuẩn hóa địa chỉ (PR #111, #115, #125, #128, #135, #136): gợi ý chuẩn hóa bằng LLM lai có kiểm chứng gazetteer, duyệt tay trên màn phân tách địa chỉ; địa chỉ thô chỉ tách khi người dùng bấm Tách; đơn chưa đủ tin cậy phải qua xác nhận tay.
- Tách địa chỉ cũ sang mới trên cả nước (PR #141, #144, #197): bảng ánh xạ cũ sang mới 10.767 dòng cho 34 tỉnh; địa chỉ tách chưa đủ chuyển sang tab Lỗi phân tách, đường tính trọng số 40; khớp mờ giữ dấu, trùng tên thì báo mơ hồ thay vì đoán; địa chỉ đã tin cậy được tách thẳng thay vì từ chối.
- Gợi ý cuộc gọi telesale tiếp theo theo quy tắc ưu tiên, tự chuyển sang cuộc gọi kế tiếp sau khi xong (PR #138).
- AI đề xuất chia đơn kho theo đợt kèm modal duyệt và giao lại (PR #139).
- Kết quả gọi CSKH điều chỉnh đơn (PR #160): 7 lựa chọn gồm xác nhận địa chỉ/nhận hàng/COD, đổi địa chỉ mới, hủy đơn qua yêu cầu chờ duyệt, hẹn giờ giao khác; đơn lỗi phân tách chuyển CSKH để gọi xác nhận.
- Hàng đợi phê duyệt ticket Hủy đơn/Hoàn hàng (PR #205): CSKH tạo ticket, Quản lý/Quản trị viên duyệt, Điều phối viên thực thi; Hủy từ mọi trạng thái chưa đóng, Hoàn chỉ từ Đã giao; mỗi phê duyệt chỉ dùng một lần.
- Giữ tồn kho khi tạo đơn và hoàn tồn khi hủy sau đóng gói hoặc trả hàng (PR #202, #204): khả dụng bằng tồn trừ phần giữ; hủy trước đóng gói chỉ trừ phần giữ, hủy sau đóng gói và Hoàn hàng cộng lại tồn.
- API nhập kho kèm ghi audit trước/sau (PR #137).
- Trung tâm cuộc gọi CSKH làm lại (PR #198, #201): trạng thái nhân viên, hàng đợi SLA, thống kê theo ngày và nhân viên, tự chia cuộc gọi cho nhân viên sẵn sàng, đơn lỗi phân tách vào hàng chờ gọi.
- Màn CSKH cho nhân viên thuần chỉ thấy việc của mình và lịch sử cuộc gọi, kèm nút lấy cuộc gọi tiếp theo và tạm dừng nhận cuộc (PR #184).
- Màn Việc của tôi cho nhân viên kho, phiếu đóng gói riêng từng đơn và in gộp theo lô (PR #186, #187, #190).
- Thiết kế lại màn tài xế mobile thành một màn hình gọn, không khung web (PR #200).
- Thêm sản phẩm mới vào kho (PR #178); sửa giá sản phẩm, kèm giá cho 7 SKU chưa có giá (PR #179).
- Danh sách hạn chế làm lại theo số liệu thật từng khách: ngưỡng cảnh báo, chặn tạo đơn khi cực đoan, gỡ hạn chế có lý do, khách hạn chế đưa sang telesale (PR #180); seed 4 cờ hạn chế demo (PR #172).
- Kênh nguồn đơn thành dữ liệu chính: tạo đơn bắt buộc chọn kênh, gộp cuộc gọi điện thoại vào nhắn tin (PR #174); chia kho trực tiếp trong bảng phân phối (PR #176).
- Tài khoản demo kho và CSKH thêm (PR #147); 4 tài khoản tài xế khớp mã TX-1002 đến TX-1005 (PR #181).
- Trợ lý AI thêm nhà cung cấp tương thích OpenAI và bản nháp ghi có cổng xác nhận (PR #153, #157, #158, #161).
- Tự động hóa: scheduler, thử lại outbox, leo thang SLA, thông báo, phân trang nhật ký chạy (PR #124); lưu trữ lakehouse và retention theo lịch (PR #132); biên zero-trust và ứng dụng GitOps (PR #127).
- Dữ liệu mẫu sinh theo phường sau sáp nhập (PR #145).

### Changed

- README định vị **3 tầng** (Tier 1 core, Tier 2 workspace H-P-D-I, Tier 3
  OMS), cập nhật 53 migration/822 test/20 service.
- `make down` không còn xóa volume; dùng `make reset` khi muốn seed lại.
- Prometheus scrape cả `core-api:3001` và `oms-api:3002`; K8s tách target
  `ordertower-core-api`/`ordertower-oms-api`.
- APISIX public `/api/openapi.json`; OpenAPI vẫn public ở API.
- Thiết kế lại giao diện: token shadcn, sidebar gập được, bố cục bảng Stripe, tiêu đề trang và nút chính thống nhất (PR #140, #152).
- Dọn text mô tả hệ thống trên màn BI, trợ lý chat kiểu ChatGPT, pill màu trạng thái đơn (PR #181, #182, #192).
- Mốc ngày dữ liệu mẫu dời sang 27/12/2026 (PR #191).
- Ô tìm kiếm trên header chuyển tới trang đơn hàng với bộ lọc (PR #195).
- Chia đơn kho theo đợt vòng tròn, bỏ chia theo điểm (PR #188).
- Tab Xác nhận chỉ hiện đơn chờ xác nhận địa chỉ (PR #182).

### Fixed

- Cookie refresh dùng `COOKIE_SECURE` thay vì hardcode `secure: false`.
- Public tracking không trả số nhà/tên đường/chuỗi địa chỉ thô.
- Audit đổi địa chỉ không lưu số nhà đầy đủ.
- Tài liệu/CHANGELOG hết mô tả “2 tầng”, “14/22 migration”, “7 dịch vụ”,
  “AI/BI chưa có”.
- Nút Xác nhận địa chỉ bấm không phản hồi: hiện banner lỗi, giải thích sai vai và lý do từng dòng, mở vai xác nhận cho Quản trị viên và Quản lý qua workflow v3 (PR #194).
- Lịch sử liên hệ của CSKH thuần chỉ hiện cuộc gọi của chính mình (PR #189).
- Nhãn tác nhân hệ thống hiển thị "Hệ thống" trong các màn audit (PR #193).
- Bỏ link yêu cầu hỗ trợ cụt trên trang theo dõi công khai (PR #185).
- Bỏ dòng Chuyến giao khỏi phiếu đóng gói của nhân viên kho (PR #203).
- Bỏ huy hiệu chuyến giao khỏi ô tài xế trong màn giám sát đội xe (PR #199).
- Thống kê danh sách hạn chế tính đúng theo từng khách, ngưỡng cảnh báo hoàn trên 70% hoặc không nhận từ 60% (PR #180).
- Tách địa chỉ: sửa mã phường cũ cho khớp danh mục, giữ mã 00199 cho phường Láng; khớp phường giữ dấu, trùng tên báo mơ hồ (PR #197).
- Sửa WAF chặn PATCH khi bấm Tách địa chỉ (PR #136).
- Hiện mã QR đăng ký OTP lần đầu cho Quản trị viên và Quản lý (PR #134).

### Removed

- Bỏ bản đồ Leaflet khỏi màn tài xế, giữ danh sách đợt giao và link Chỉ đường (PR #207).
- Bỏ nhiệt độ và pin khỏi màn giám sát đội xe (PR #173).

### Ghi nhận các thay đổi đã có trên `dev` sau `0.1.0`

- Keycloak MFA TOTP cho admin/manager; OpenBao dev; APISIX/WAF/rate limit;
  RLS tenant; outbox/automation.
- Telemetry IT/OT + twin + NGSI-LD; lakehouse-lite Parquet; lineage DX-Score;
  BI/DX-Score/cold data.
- Trợ lý AI tool-calling + citation + guardrail + draft confirmation gate;
  AI phân công; assistant widget.

## [0.1.0] - 2026-11-26

### Added

- Khung khởi tạo của repo: cấu trúc thư mục, hồ sơ giấy phép, cấu hình hạ tầng, CI và dữ liệu mẫu.
- Luồng đơn tối thiểu và Workflow engine tách riêng khỏi API nghiệp vụ (PR #18): engine đọc định nghĩa luồng từ tệp JSON có phiên bản, 9 trạng thái và 10 chuyển trạng thái; audit log nối chuỗi hash SHA-256 có endpoint kiểm chứng; rào chắn tồn kho, độ tin cậy địa chỉ và hướng xử lý.
- Hạ tầng dữ liệu nền tảng (PR #19): Postgres 16 trong Compose, script khởi tạo tạo role `ordertower_app` và cơ sở dữ liệu `ordertower`.
- Củng cố Workflow engine (PR #20): thực thể WorkflowInstance với vòng đời riêng (tạm dừng, tiếp tục, kết thúc); xác thực JWT Keycloak qua JWKS và phân quyền theo vai trò; luồng phê duyệt cho sửa đơn đã đóng, người xin không tự duyệt, chỉ Quản lý và Quản trị viên duyệt, từ chối bắt buộc có lý do, 1 phê duyệt chỉ dùng 1 lần.
- Lưu bền Postgres (PR #21): đơn hàng, workflow instance, audit, phê duyệt và tồn kho lưu vào Postgres qua migration 001; khởi động lại API vẫn còn dữ liệu, đơn mới nối số đúng.
- Mô đun Shipment (PR #22): vòng đời shipment 5 trạng thái (Chờ điều xe, Đang giao, Đã giao, Giao thất bại, Đã hủy), điều xe kèm tài xế và xe, bằng chứng giao hàng bằng ảnh, lưu bền qua migration 002.
- Hồ sơ phát hành và SBOM (PR #23): `sbom/api.cyclonedx.json` (456 thành phần) và `sbom/web.cyclonedx.json` (358 thành phần) sinh từ lockfile bằng @cyclonedx/cyclonedx-npm; cập nhật LICENSES.md.
- Nối shipment vào chuyển trạng thái đơn (PR #24): điều xe, giao hàng và báo thất bại đi qua đúng luồng chuyển trạng thái của đơn; chuyển trực tiếp bị rào chắn chặn khi thiếu bằng chứng đã điều xe hoặc ảnh giao hàng.
- Mô đun Vehicle (PR #25): xe có biển số duy nhất, 3 trạng thái (Sẵn sàng, Đang giao, Bảo trì), điều xe chỉ dùng xe Sẵn sàng, lưu bền qua migration 003, 122 test.
- Mô đun Driver (PR #26): tài xế có số điện thoại và tên đăng nhập duy nhất, 3 trạng thái (Sẵn sàng, Đang giao, Tạm nghỉ); tài xế chỉ được giao hoặc báo thất bại shipment của chính mình, lưu bền qua migration 004, 144 test.
- Mô đun DeliveryEvent (PR #27): nhật ký giao hàng chỉ thêm không sửa, sự kiện tự động khi điều xe, giao hàng và báo thất bại, lưu bền qua migration 005, 160 test.
- Mô đun Channel (PR #28): kênh Chat, Web và Điện thoại có sẵn, tên kênh duy nhất, đơn hàng kiểm tra channelId tồn tại, lưu bền qua migration 006, 179 test.
- Mô đun Return (PR #29): hoàn hàng chỉ tạo khi đơn đã giao và chỉ có 1 hoàn đang mở mỗi đơn; duyệt hoặc từ chối chỉ Quản lý và Quản trị viên, hoàn tiền chỉ Điều phối viên, lưu bền qua migration 007, 197 test.
- Mô đun Customer (PR #30): khách hàng có số điện thoại duy nhất, đơn hàng kiểm tra customerId tồn tại, lưu bền qua migration 008, 213 test.
- Đăng nhập Keycloak cho web (PR #31): nút đăng nhập chuyển tới Keycloak theo PKCE S256, token chỉ nằm trong cookie httpOnly, toàn bộ mã xác thực ở phía server, web gọi API qua APISIX.
- Trường bổ sung của đơn (PR #32): số điện thoại, mốc giao hẹn và tổng tiền do server tính; giá đơn vị theo SKU trong kho, lưu bền qua migration 009, 224 test.
- Nối màn Danh sách đơn (PR #34): danh sách và tạo đơn từ API thật, bỏ chọn nhiều vì API không cho đổi trạng thái trực tiếp.
- Nối màn Chi tiết đơn (PR #35): chuyển trạng thái theo định nghĩa luồng và vai trò, nhập lý do và hướng xử lý khi rào chắn yêu cầu, hash audit thật.
- Nối thao tác giao hàng (PR #37): tạo shipment, điều xe, giao hàng, báo thất bại và hủy ngay trên trang chi tiết đơn; bằng chứng giao hàng nhập bằng mã khóa ảnh.
- Nối màn Hàng đợi duyệt (PR #38): duyệt và từ chối phê duyệt thật theo tab trạng thái, bỏ cột mức độ.
- Nối màn Theo dõi đơn hàng (PR #39): tra cứu đơn thật, timeline từ lịch sử đơn, nhật ký giao hàng, tài xế và biển số thật; màn này yêu cầu đăng nhập.
- Nối màn Tài xế (PR #40): danh sách và chi tiết theo tài xế đăng nhập, giao hàng và báo thất bại thật; bỏ nút bắt đầu giao và nút chụp ảnh.
- Nối màn Tổng quan (PR #41): KPI, luồng 9 trạng thái, hàng đợi duyệt, rào chắn và bảng SLA đều tính từ API thật; bỏ 2 section BI và DX-Score vì chưa có API.
- Nối màn Kho (PR #42): bảng tồn kho theo SKU thật, trạng thái hiển thị theo ngưỡng 100; bỏ lô, hạn dùng, hàng đang về và đề xuất nhập.
- Nối màn Phân tách địa chỉ (PR #43): tab chờ tách và xác nhận từ API thật, sửa địa chỉ tính lại độ tin cậy, bỏ số tin cậy 78 và 62 viết cứng.
- Nối màn Quản trị (PR #44): bảng audit thật với hash đủ 64 ký tự, dòng xác minh chuỗi hash và bảng định nghĩa luồng; bỏ section người dùng và cài đặt vì không có API.
- Nối màn Telesale (PR #46): tab đơn ưu tiên từ API thật, lọc theo quy tắc SLA (hạn giao quá hoặc trong 24 giờ, độ tin cậy địa chỉ dưới 70).
- Tài liệu chuẩn bị Mốc 2 (PR #47): cập nhật CHANGELOG, tài liệu kiến trúc, SBOM cho web và runbook demo.
- Dockerfile cho web (PR #48): build web bằng Docker với `output: standalone`, thêm `KEYCLOAK_INTERNAL_URL` cho gọi nội bộ trong Compose.
- Menu theo vai trò (PR #50): sidebar lọc theo vai trò đăng nhập, chặn màn không có quyền, trang chủ chuyển tới màn đầu tiên được phép.
- Dữ liệu mẫu seed (PR #51): API tự seed khi kho trống, 5 xe, 5 tài xế, 3 kênh, 11 SKU và 8 đơn mẫu ở các trạng thái khác nhau.
- Chuyển thẳng tới đăng nhập khi chưa đăng nhập (PR #55): mọi trang chuyển tới Keycloak thay vì hiện khung trống.
- Panel hoàn hàng theo kênh ở màn Chăm sóc khách hàng (PR #59): tỷ lệ hoàn theo kênh và KPI hoàn đang chờ xử lý tính từ API thật, chỉ hiển thị.
- Đóng đơn bằng hoàn hàng đã duyệt (PR #60): chuyển Đã giao sang Hoàn chấp nhận `returnId`, hướng xử lý suy ra từ hoàn hàng, chỉ hoàn Đã duyệt hoặc Đã hoàn tiền mới dùng được, 245 test.
- Mục Trả hàng trên trang chi tiết đơn (PR #61): liệt kê, tạo, duyệt, từ chối và hoàn tiền theo vai trò; đóng đơn được chọn hoàn đã duyệt thay vì nhập tay.
- API phân công đơn và nhật ký cuộc gọi (PR #62): điều phối viên chia đơn telesale hoặc kho, nhân viên chăm sóc khách hàng ghi nhật ký cuộc gọi, tối đa 1 phân công đang mở mỗi loại trên mỗi đơn, 277 test.
- Gộp Telesale vào Chăm sóc khách hàng (PR #63): Telesale thành mục Cuộc gọi trong màn CSKH, dùng chung lịch sử liên hệ, bỏ mục Telesale khỏi menu, `/telesale` chuyển hướng sang `/customer-care`; điều phối viên được xem màn CSKH để chia đơn.
- API cờ hạn chế (PR #64): tạo cờ hoàn nhiều lần, đề xuất hạn chế, Quản lý và Quản trị viên duyệt hoặc từ chối, tối đa 1 cờ đang mở mỗi đơn; khách hạn chế suy ra từ cờ, không lưu cờ trên khách hàng, 306 test.
- Nối màn Danh sách hạn chế (PR #65): bảng cờ, KPI và dialog quyết định từ API thật, số điện thoại che một phần, tìm kiếm theo số đầy đủ.
- Nối màn Phân phối đơn (PR #66): bàn điều phối đóng gói 3 tab từ phân công kho và đơn hàng thật, cảnh báo vượt tải chuẩn 30 đơn, mục Việc của tôi ở màn Kho chỉ nhân viên kho thấy.
- API theo dõi công khai (PR #67): `GET /api/public/tracking?orderId=&phone=` không cần đăng nhập, sai mã đơn hay số điện thoại đều trả chung 404, không trả số điện thoại hay hash audit, 321 test.
- Nối màn Theo dõi đơn hàng sang endpoint công khai (PR #68): khách vãng lai tra cứu bằng mã đơn và số điện thoại, không cần đăng nhập; bỏ route tra cứu cũ cần đăng nhập.
- Cập nhật tài liệu tổng hợp đến commit `5abcf9f` (PR #69): cập nhật `CHANGELOG.md`, `docs/architecture.md` và ghi chú biến môi trường mẫu CI trong `.github/workflows/ci.yml`.
- Mở rộng dữ liệu mẫu Mốc 3 (PR #71): thêm `scripts/generate-sample-data.mjs` sinh xác định 40 SKU và 112 đơn lịch sử (`LS-1001`..`LS-1112`) trong 28 ngày kèm 13 đơn hoàn, nạp qua đường dịch vụ thật lúc khởi động để đạt 120 đơn mẫu (cùng 8 đơn demo `DH-1001`..`DH-1008`).
- Mô-đun BI pilot (`services/api/src/bi/`, migration `012_bi.sql`, PR #72): dự báo nhu cầu theo SKU và kênh từ dữ liệu đã giao, phát hiện 3 bất thường (tồn kho dưới 7 ngày, tỷ lệ hoàn kênh cao, cầu tăng đột biến), sinh đề xuất kèm đầu vào đối soát, duyệt/từ chối và ghi nhận phản hồi (`Quản lý`/`Quản trị viên`), tính và lưu snapshot `DX-Score v1` theo 4 trục H-P-D-I.
- Nối màn BI & DX-Score (`/bi-dx-score`, PR #73): hiển thị dự báo, bất thường, duyệt/từ chối đề xuất, ghi phản hồi kết quả và tính DX-Score từ API BI thật.
- API ticket chăm sóc khách hàng (`services/api/src/tickets/`, migration `013_tickets.sql`, PR #74): tạo và chuyển trạng thái xuôi 1 chiều (`Mới` -> `Đang xử lý` -> `Chờ khách` -> `Đã đóng`), tính 4 KPI trực tiếp từ DB và nạp 14 dòng mẫu đóng băng (`YC-018`..`YC-031`) khi bảng trống.
- Nối phần ticket và 4 KPI trạng thái trên màn Chăm sóc khách hàng (`/customer-care`, PR #75) với API ticket thật.
- Tổ chức mục Cuộc gọi trên màn Chăm sóc khách hàng thành 4 tab telesale theo trạng thái phân công và độ tin cậy địa chỉ (PR #76).
- Nối phần Lịch sử liên hệ trên màn Chăm sóc khách hàng với API nhật ký cuộc gọi thật (`/api/call-logs`, PR #77).
- Tách mục Cuộc gọi trên màn Chăm sóc khách hàng thành tab riêng trên giao diện CSKH (PR #81).
- Hiển thị nội dung màn Tổng quan (`/`) phù hợp theo từng vai trò đăng nhập (PR #82).
- Siết chặt phân quyền RBAC trên API (`RolesGuard`, `@Roles()`, `services/api/src/auth/permissions.ts`, PR #83) và giới hạn phạm vi dữ liệu tài xế chỉ xem đơn/shipment/sự kiện của chính mình.
- Dịch vụ dữ liệu phi cấu trúc Tầng 1 (`services/api/src/storage/`, migration `014_files.sql`, PR #86): upload/tải file qua SeaweedFS S3 (`@aws-sdk/client-s3`), kiểm dịch ClamAV qua `INSTREAM` (tùy chọn fail-closed với `CLAMAV_REQUIRED=true`), route proxy `/api/files` trên web và gắn ảnh bằng chứng giao hàng (`proofPhotoFileId`) ở màn tài xế.
- Hồ sơ phát hành `0.1.0`: cập nhật `sbom/api.cyclonedx.json` (491 thành phần) và `LICENSES.md` (bổ sung `@aws-sdk/client-s3` và `ClamAV`).

### Fixed

- Sửa header SPDX trong Dockerfile của web (PR #49): dùng `#` thay cho `//` để Docker đọc được.
- Sửa khởi động API (PR #52): đánh dấu pool kiểm thử của DbService là tùy chọn để Nest khởi động được ứng dụng.
- Ép file `.sh` về LF (PR #53): thêm `.gitattributes` để script khởi tạo Postgres không bị lỗi CRLF trên Windows.
- Sửa lỗi tràn số thứ tự audit (PR #54): ép kiểu BIGINT của Postgres về số trước khi cộng, kèm test hồi quy.
- Sửa chuyển hướng đăng nhập và đăng xuất (PR #56): callback dùng `APP_ORIGIN` thay cho `request.url`, đăng xuất dùng đúng URI đã đăng ký.
- Đọc vai trò từ access token (PR #58): Keycloak 26 không gắn vai trò vào ID token, web đọc vai trò từ access token, ID token chỉ làm dự phòng.
- Tách nội dung màn BI & DX-Score theo từng tab và bỏ badge phê duyệt viết cứng trên thanh điều hướng (PR #78).
- Đọc đúng mảng `rows` và `anomalies` từ object trả về của `/api/bi/forecast` và `/api/bi/anomalies` trên màn BI & DX-Score (PR #79).
- Phân trang các cột trong tab cần chú ý ở màn Phân phối đơn (`/distribution`, PR #80).
- Cho phép các route công khai `/api/health` và `/api/public/tracking` đi qua APISIX mà không bị chặn xác thực (PR #83).
