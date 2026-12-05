<!-- SPDX-License-Identifier: Apache-2.0 -->
# Đối chiếu đề OLP PMNM 2026 - OrderTower

> Cập nhật: 05/12/2026. Đối chiếu theo đề `de-thi-phan-mem-nguon-mo-olp-2026.txt`.
> Cập nhật 05/12: Tier 2 rút gọn còn Tổng quan + 4 trang (PR #216); test API
> 102 suite/1108 test; 60 migration SQL; main chậm dev 41 commit; Leaflet đã
> bỏ khỏi màn tài xế (PR #207); ClamAV ghim 1.5.5; Tier 2 chưa độc lập với
> OMS theo báo cáo chấm giám khảo ngày 03/12/2026.
> Đây là đánh giá kỹ thuật nội bộ, không phải điểm chính thức của BTC.
> Kiến trúc đích: `docs/olp-2026-target-architecture.md`.
> Kế hoạch: `docs/olp-2026-workplan.md`.

## 1. Cách đọc trạng thái

- **Đạt**: có code + demo + test, đúng yêu cầu.
- **Đạt một phần**: có code nhưng thiếu ranh giới/độ sâu/bằng chứng.
- **Chưa**: chưa có hoặc chỉ là tài liệu/placeholder.

## 2. Ba tầng kiến trúc

| Yêu cầu | Hiện trạng | Trạng thái | Hành động |
|---|---|---|---|
| Tier 1 headless, không UI | `core-api` (`main.core.ts`) chỉ nạp CoreModule; không có OMS, không UI; OpenAPI core riêng; database `ordertower_core`, schema lõi `core` | **Đạt** | UI Tier 2 nằm trong `/workspace/*` của web `:3000` |
| Tier 2 ứng dụng H-P-D-I | `apps/web/app/workspace/*` có Tổng quan + 4 trang: H (Việc của tôi), P (Phê duyệt), D (Phân tích), I (Trợ lý AI); sidebar 20 mục gom theo chức năng, không ghi nhãn Tier/H-P-D-I | **Đạt phần lớn** | Còn vector RAG/tìm kiếm hợp nhất; drive/wiki/form designer đã cắt khỏi phạm vi theo PR #216 |
| Tier 3 ứng dụng nghiệp vụ | `oms-api` (`main.oms.ts`) + `apps/web` route gốc có orders, inventory, shipments, returns, tickets; database `ordertower_oms` | **Đạt** | Dần dùng core API qua HTTP/outbox; schema `oms` |
| Phân tách 3 tầng rạch ròi | 2 backend deployable + UI route group; core-api không có OMS; database vật lý `ordertower_core`/`ordertower_oms` (migration 031-039). **Ngoại lệ: Tier 2 chưa độc lập** - `insight-api` vẫn import module OMS in-process (xem hàng dưới) | **Đạt một phần** | Audit + notifications + approvals + storage + workflow instance đã qua CoreClient; OMS bỏ CoreModule tổng; audit read/workflow version/SLA đã qua CoreClient; core đọc OMS qua OmsClient HTTP; OMS không đọc/ghi bảng core; compensation bền vững trong `oms.workflow_compensations`; role OMS không CONNECT DB core |
| Tier 2 độc lập với OMS | **Chưa**: `insight-api` (`main.insight.ts`, :3008) nạp `bi`/`assistant`/`archive`/`telemetry`, các module này import trực tiếp module OMS in-process: `bi.module.ts:7-9` (Inventory/Orders/Returns), `assistant.module.ts:8-14` (Drivers/Inventory/Orders/Shipments/Vehicles), `archive.module.ts:6` (Orders), `telemetry.module.ts:6-8` (Drivers/Shipments/Vehicles). `insight.module.ts:3-7` tự ghi "vẫn dùng chung provider OMS trong giai đoạn chuyển tiếp". `compose.yaml:429-458` cho `insight-api` `DB_SEARCH_PATH: "oms,public"`, `OMS_DATABASE_URL`, `depends_on: oms-api healthy`: tắt OMS thì insight-api không chạy được | **Chưa** | Tách insight-api gọi OMS qua HTTP thay vì import in-process; việc nhiều ngày, làm sau nộp |

## 3. Bốn dịch vụ lõi bắt buộc

| Dịch vụ | Bằng chứng hiện có | Trạng thái | Khoảng trống |
|---|---|---|---|
| Identity/SSO | Keycloak 26.8.1, PKCE S256, JWT JWKS, RBAC 7 vai, MFA TOTP admin/manager, tenant claim, service account client_credentials, standard token exchange V2, user admin API | **Đạt** | User self-service admin UI (tùy chọn) |
| API Gateway | APISIX 3.19 standalone, OIDC, rate limit, security headers; WAF Coraza/CRS; profile TLS/mTLS nội bộ | **Đạt** | TLS ingress production, route theo tầng, public OpenAPI |
| Dữ liệu cấu trúc | Postgres 16, 60 migration (001-057), database `ordertower_core`/`ordertower_oms`, schema `core`/`oms`, transaction, RLS, audit hash chain + WORM trigger, search, outbox, PostgREST read-only views + APISIX JWT/tenant | **Đạt** | Temporal, semantic layer |
| Dữ liệu phi cấu trúc | SeaweedFS S3, ClamAV INSTREAM, metadata/hash, file API, proof photo, versioning, signed URL, retention | **Đạt** | Full-text, e-Office |
| Workflow | Engine JSON tự viết, 9 trạng thái/10 chuyển, version pinning, task inbox, SLA, approval, deployment, BPMN 2.0 export/import persist, BPMN runtime `bpmn-engine`, đồng bộ OMS, uỷ quyền task | **Đạt phần lớn** | Form designer, tích hợp order-flow sang BPMN |
| Headless/PaaS | `core-api` không UI, chạy độc lập; `APP_MODE=all\|core\|oms` cùng image; `libs/core`/`libs/oms` + dependency-cruiser; OpenAPI core chỉ có path lõi; OMS là deployable riêng; database vật lý tách `ordertower_core`/`ordertower_oms` | **Đạt** | SDK, HTTP client/outbox |

**Kết luận:** 4/4 nhóm dịch vụ bắt buộc có chức năng chạy thật. Nếu rubric chỉ
kiểm 4 nhóm thì đạt; nếu kiểm "PaaS tách biệt" thì cần Phase 1-2b.

## 4. Bốn nguyên lý thiết kế

| Nguyên lý | Bằng chứng hiện có | Trạng thái | Khoảng trống |
|---|---|---|---|
| (i) Hot/cold + lakehouse | Archive đơn đóng -> Parquet/S3, manifest, cold analytics, scheduler 24h, `ARCHIVE_RETENTION_DAYS`; truy vấn lạnh bằng DuckDB thật: `GET /api/archive/orders/duckdb` (`archive.controller.ts:62`, `archive.service.ts:361-401`, trả `source=duckdb`) | **Đạt lite** | Chưa purge OLTP; chưa Trino/Iceberg; retention chưa là vòng đời đầy đủ |
| (ii) IT/OT + twin | Telemetry HTTP, device key, twin online/stale/offline, NGSI-LD tối giản, UI `/fleet-twin`; MQTT thật qua Mosquitto (`compose.yaml:198-199`, `telemetry-mqtt.service.ts:52-54`, publish tạo reading `source=device`); PostGIS thật: `geom geometry(Point, 4326)` + GIST (`050_oms_postgis.sql:6,12-13`), `/telemetry/map` trả GeoJSON | **Đạt lite** | Chưa Orion/thiết bị thật; mô phỏng; chưa mắt xích "vượt ngưỡng -> mở phiếu workflow" (`ingest()` chỉ lưu reading, không kiểm tra ngưỡng) |
| (iii) Governance + lineage | Lineage snapshot -> P/D/I/H -> recommendation -> order/audit/archive; DX-Score; catalog bảng + quality checks (API `/api/catalog/*`); feedback | **Đạt lite** | Chưa OpenMetadata/DataHub; quality mới 8 check |
| (iv) Zero-Trust + GitOps + recovery | WAF, ClamAV, OpenBao TLS/AppRole, RLS, SSO, rate limit, NetworkPolicy, ArgoCD core/oms/web, TLS ingress, profile TLS/mTLS compose, backup/restore | **Đạt phần lớn** | HSM/CA thật, telemetry key tĩnh, chưa Velero/DR tự động |

## 5. Bảy lớp tham chiếu

Đề nêu 7 lớp là **ví dụ tham khảo**, không bắt buộc phủ hết.

| Lớp | Có | Thiếu | Trạng thái |
|---|---|---|---|
| L1 Giao diện | Next.js, Tailwind, web theo vai | WebSocket, mobile native | Một phần |
| L2 Biên mạng | APISIX, Keycloak, OpenBao TLS/AppRole, ClamAV, Coraza, profile TLS/mTLS | MFA toàn bộ, PKI/HSM thật, mTLS toàn bộ service | Mạnh một phần |
| L3 Tác nghiệp | Postgres, workflow, lakehouse-lite, lineage, PostGIS (`050_oms_postgis.sql`) | Orion/NGSI-LD đầy đủ, auto API | Một phần |
| L4 Tự động hóa | GitHub Actions, ArgoCD app/observability | Flowable/n8n/Kestra, Velero, GitOps full | Yếu |
| L5 Dữ liệu lớn | SeaweedFS, Parquet cold, audit hash chain + WORM trigger, checkpoint S3 primary + replica + SHA-256, Object Lock tùy chọn | Kafka/NATS, Iceberg, ImmuDB, replication vùng độc lập | Một phần |
| L6 Phân tích/AI | BI rule-based, DX-Score, assistant tool-calling, DuckDB cold query, OCR Tesseract (`POST /api/ocr`, route web `/api/ocr`) | Trino, vector RAG, GIS đầy đủ | Một phần |
| L7 Quản trị/tìm kiếm | Prometheus/Grafana, lineage custom | OpenMetadata, Meilisearch/Qdrant, log tập trung | Một phần |

## 6. PoF - 50 điểm

| Tiêu chí | Hiện trạng | Trạng thái | Hành động |
|---|---|---|---|
| License OSI-approved | Apache-2.0, LICENSE/NOTICE, `reuse lint` 938/938 file | **Đạt phần lớn** | 45 file dựa vào `REUSE.toml` aggregate; bổ sung header file mã nguồn |
| Bản sao toàn văn license | `LICENSES/Apache-2.0.txt`; `LICENSES.md` liệt kê thành phần | **Đạt một phần** | Thêm bản toàn văn MIT/ISC/OFL/MPL/GPL/PostgreSQL/AGPL; `THIRD_PARTY_NOTICES.md` |
| Source management public | GitHub public, issues/PR template | **Đạt** | `main` cũ 41 commit (03/12); merge/release v1.0.0 đang chuẩn bị |
| Build from source | Dockerfile API/web, compose, Makefile; local build pass; CI typecheck/build/test + docker build | **Đạt phần lớn** | Cần clean-clone test và release artifact trên `main` |
| README/CHANGELOG/bug tracker | README 3 tầng, CHANGELOG có [0.2.0] (mục [1.0.0] đang chuẩn bị), GitHub Issues | **Đạt phần lớn** | Còn release/tag mới và rà số liệu sau full test |
| Không dùng công cụ đóng | Stack chủ yếu Apache/MIT/MPL | **Đạt** | Kiểm tra image mới; tránh BSL/SSPL/RSAL |

## 7. Demo và trình bày

| Yêu cầu | Hiện trạng | Trạng thái |
|---|---|---|
| Hệ thống chạy thử | Docker Compose 14 service mặc định (18 khi bật đủ profile secrets/observability); stack đang chạy; health/public tracking/protected 401 pass | **Đạt** |
| Demo 15 phút | Đã có `docs/demo-final-runbook.md`; runbook M2 19/11 chỉ còn để đối chiếu lịch sử | **Đạt** |
| Slide/sơ đồ | Chưa có trong repo | **Chưa** |
| Internet demo | Chưa có public URL | **Chưa** (khuyến khích) |
| Kể chuyện H-P-D-I | Sidebar 20 mục, 2 nhóm lớn (Nghiệp vụ, Không gian làm việc); `/workspace` là hub Tổng quan + 4 trang; còn polish các màn MVP | **Đạt** |

## 8. Bằng chứng kiểm chứng (03/12/2026, cập nhật số liệu 05/12/2026)

| Kiểm tra | Kết quả |
|---|---|
| `npm test -- --runInBand` (services/api) | 102/102 suite, 1108/1108 test pass |
| `npm run typecheck` + `build` (API) | Pass |
| `npm run typecheck` + `lint` + `build` (web) | Pass (1 warning hook deps) |
| `reuse lint` | 938/938 file compliant |
| `docker compose config -q` | Pass, 14 service mặc định (18 khi bật đủ profile) |
| `kubectl kustomize infra/gitops/app` | Pass |
| Core API health / OMS API health | 200/200 |
| Core API `/api/orders` | 404 (core không nạp OMS) |
| Core OpenAPI | Chỉ 19 path lõi (audit/approval/workflow/files/notifications/health) |
| OMS OpenAPI | 66 path nghiệp vụ (`packages/contracts/openapi/oms.openapi.json`) |
| `/workspace/*` | Có route; `/notifications`, `/approval-queue` cũ trả 404 |
| Public tracking | 200, không lộ SĐT/tên khách; địa chỉ đã mask |
| API bảo vệ thiếu token | 401 |
| Tách database vật lý | `ordertower_core` chỉ có schema `core` (9 bảng); `ordertower_oms` chỉ có schema `oms` (31 bảng); `public` mỗi DB chỉ còn `schema_migrations` |
| Migration per schema | Baseline 001-039 nạp sẵn; `db-migrate` chạy `DB_MIGRATION_SCOPE=core` rồi `oms`; API đặt `DB_RUN_MIGRATIONS=false` |
| Role DB tách quyền | `core-api` = `ordertower_app` (migration/RLS); `oms-api` = `ordertower_oms` (DML-only). OMS không có CONNECT vào `ordertower_core`, không USAGE schema `core` |
| Audit WORM | `UPDATE`/`DELETE` trực tiếp `core.audit_log` bị trigger từ chối (`audit_log is append-only`); migration 040 |
| Audit checkpoint | Checkpoint #7 seq=1512 có SHA-256; ghi primary + replica bucket `ordertower-audit-replica`; verify trả `valid=true`, object/replica/chain khớp; bảng checkpoint append-only; Object Lock bật qua `AUDIT_WORM_OBJECT_LOCK` khi bucket hỗ trợ |
| TLS/mTLS nội bộ | `make tls-smoke` 8/8: APISIX 9443 TLS, core/oms HTTPS bắt buộc client cert, từ chối client không cert, OpenBao TLS + AppRole, API 401 |
| OpenBao production-like | Raft + TLS + audit file declarative; AppRole `ordertower-api` login OK; KV `secret/ordertower`; API entrypoint đọc secret qua AppRole (không dùng root token) |
| Bảo mật/PII | Auth guard (public/thiếu token/token sai), internal token timing-safe (503/401/đúng), roles guard, PII address mask, public tracking không street/raw, assistant redaction/guard, tenant RLS, TLS helper |
| Contract API | `packages/contracts` snapshot OpenAPI core/oms + 4 JSON Schema; `contracts.spec` so khớp, cập nhật bằng `UPDATE_CONTRACTS=1` |
| Ranh giới module | `libs/core`/`libs/oms` + `dependency-cruiser` rule `core-no-oms`: 302 module, 0 vi phạm; `APP_MODE=core`/`oms` chạy cùng image |
| Tier 2 chưa độc lập với OMS | `insight-api` import module OMS in-process: `bi.module.ts:7-9`, `assistant.module.ts:8-14`, `archive.module.ts:6`, `telemetry.module.ts:6-8`; `insight.module.ts:3-7` tự ghi giai đoạn chuyển tiếp; `compose.yaml:429-458` cho `insight-api` `DB_SEARCH_PATH: "oms,public"` + `OMS_DATABASE_URL`, phụ thuộc `oms-api healthy`. Xóa OMS khỏi repo thì insight-api không build/chạy được |
| UI một cổng | Web `:3000` chứa cả Tier 2 H-P-D-I và Tier 3 OMS; sidebar 20 mục, 2 nhóm lớn (Nghiệp vụ, Không gian làm việc), mỗi nhóm gom theo chức năng; `apps/workspace`/`apps/oms` là app tách rời tùy chọn |
| Tách backend D/I | `insight-api` (3008) cho BI/catalog/archive/assistant/telemetry; OMS direct `/api/bi/forecast` 404, insight 401, gateway với manager 200 |
| PostGIS/MQTT | PostGIS extension + `geom Point(4326)`/GIST; 131 reading có geom; publish MQTT tạo reading `source=device`; `/telemetry/map` trả 5 feature GeoJSON |
| Backup/DR | Manifest Velero Schedule + pgBackRest CronJob; `docs/backup-restore.md` checklist; script backup/restore compose có SHA-256 |
| DuckDB cold query | `/api/archive/orders/duckdb` trả `source=duckdb`, run `AR-1005`, group theo state |
| Restore drill | `scripts/restore-drill.sh` pass: core `audit_log` 1515 dòng, OMS `orders` 144 dòng, DB tạm đã xóa |
| Bốn nguyên lý | `principle-check` pass: archive 4 run/79 manifest, DuckDB CLI, MQTT->geom 133, snapshot 118/audit 1515, APISIX/WAF/ClamAV/OpenBao/Mosquitto/insight chạy |
| Audit search | OMS gọi `/api/audit/search?q=DH-1031` qua `CoreClient.searchAudit` -> core internal search; trả total=3, items đúng; `from` sai trả 400 |
| PostgREST core | `:3004/workflow_summary` trả JSON tổng hợp; `:3004/audit_recent` không có detail/PII; OpenAPI 200 |
| PostgREST OMS | `:3005/order_summary` và `:3005/inventory_status` trả JSON; role `ordertower_read` chỉ SELECT, POST vào view bị từ chối quyền |
| PostgREST qua APISIX | `/api/auto/core/workflow_summary` thiếu token trả 401; token hợp lệ trả 200; `X-Userinfo tenant-z` trả rỗng, không header trả tenant default |
| Audit outbox | `DH-1025`: 2 event trong `oms.audit_outbox` processed; `core.audit_log.source_event_id` âm; core không còn nhận audit event mới từ OMS |
| Internal audit ingest | `POST /api/audit/ingest` thiếu token trả 401; token đúng append audit thành công |
| Keycloak service account | `client_credentials` trả 200, `azp=ordertower-service`, `aud=ordertower-web`, role `dispatcher`; gọi `/api/orders` bằng service token trả 200 |
| Token exchange V2 | Đổi service token qua token-exchange trả 200, audience `ordertower-web`, role `dispatcher`; gọi `/api/orders` trả 200 |
| Keycloak user admin API | `/api/admin/users?search=demo` trả 5 user; role `demo.admin` = `admin`; gỡ role `admin` khỏi service account -> admin API 403, token còn `dispatcher` |
| Tenant qua audit HTTP | Event OMS có `tenantId=default`; ingest `tenant-z` ghi `audit_log.tenant_id=tenant-z` |
| Notifications HTTP | Core internal ingest tạo notification; OMS `GET /api/notifications` qua `HttpNotificationsService` trả cùng item; thiếu token 401 |
| Approvals HTTP | OMS `POST /api/approvals` tạo `AP-1002` qua CoreClient; OMS/core list cùng thấy; internal thiếu token 401 |
| Storage HTTP | OMS upload `F-1011` qua CoreClient; OMS/core get cùng file; content bytes khớp; internal thiếu token 401 |
| Storage signed URL | `F-1013` ký URL 120s qua OMS -> core; GET URL trả 200 `image/png`; expires ngoài 30-3600 trả 400 |
| Storage retention | Unit test file cũ 10 ngày bị xóa mềm + xóa object, file mới giữ `clean`; scheduler tắt khi `FILE_RETENTION_DAYS=0` |
| Storage versioning | Upload `F-1014` là version 2 của `F-1013`; bản 1 `is_current=false`, bản 2 `true`; đã dọn dữ liệu test |
| Workflow HTTP | Order `DH-1027` tạo `WF-1139` ở core qua CoreClient; transition `Đã kiểm tra` đồng bộ OMS/core; history=2 |
| BPMN 2.0 | Export `order-flow` v1 trả XML 4.076 ký tự có startEvent/sequenceFlow; preview parse lại đúng states/transitions/guards/approvals; web `/workspace/processes` 200 lúc kiểm chứng (trang đã cắt khỏi workspace theo PR #216) |
| BPMN import persist | OMS import `order-flow` v3 qua internal token -> `oms.workflow_definitions`; active v3 trả definition v3; export BPMN v3 200; đã dọn dữ liệu test |
| BPMN runtime | Start `order-flow` dừng ở task "Đã kiểm tra"; complete chuyển "Chờ kho"; get trả `running`/`DH-9201`; đã dọn instance test |
| Task delegation | Unit test uỷ quyền cùng vai, task inbox có `delegatedFrom`, thu hồi + audit; migration 045 đã áp dụng |
| ID counters/outbox OMS | `DH-1028` dùng `oms.id_counters`; event `order.created` nằm `oms.outbox_events`; `core.outbox_events` không có event mới |
| Audit read/version/SLA | OMS audit list 1501 bản ghi qua core HTTP; workflow version qua HTTP; SLA scan dùng instances HTTP thay vì join core |
| OmsClient ngược | Upload `F-1013` qua core vẫn kiểm tra order OMS; workflow tasks trả 200; không query chéo schema |
| Saga-lite | `DH-1030` tạo/transition bình thường; `revertTransition` nội bộ sẵn sàng; lỗi create/transition được terminate/revert |
| Compensation bền vững | `DH-1031` tạo `WF-1143`; probe `WF-999998` vào `oms.workflow_compensations` được scheduler xử lý status `processed`, attempts=1 |
| Luồng thật sau tách DB | `DH-1031` tạo/transition qua `ordertower_oms` + `ordertower_core`; state và workflow instance đồng bộ |
| `origin/main` vs `origin/dev` | `3c9ff69` (03/12) vs `2bc53d1` (05/12), main lệch 41 commit |
| Migration | 60 file SQL (001-057) |

## 9. Tóm tắt khoảng trống ưu tiên

### P0 - nộp bài

1. Merge `dev` -> `main`; tag/release mới; rà lại README/architecture sau
   khi merge.
2. CI typecheck/build/test + clean clone build (CI đã xanh trên `dev`; cần clean-clone build và release artifact).
3. Runbook demo 15 phút (đã có); slide/video/public URL còn thiếu.
4. `/workspace/*` H-P-D-I trong web `:3000`: Tổng quan + 4 trang (Việc của
   tôi, Phê duyệt, Phân tích, Trợ lý AI); sidebar 20 mục, 2 nhóm chức năng.
   Các trang drive/wiki/calendar/search/map/agents/forms/kanban/OCR đã cắt
   khỏi workspace theo PR #216; PostGIS đã có ở telemetry, còn WebGIS đầy đủ.
5. Cookie Secure, public OpenAPI, PII public tracking/audit (đã sửa trong
   nhánh này).

### P1 - kiến trúc/điểm cao

1. `core-api`/`oms-api` đã tách deployable + schema `core`/`oms`; shared
   kernel còn in-process nhưng audit/notification/approval/storage/workflow
   đã có CoreClient/outbox; còn SDK/contract client.
2. UI `/workspace/*` đã có (Tổng quan + 4 trang) trong một cổng `:3000`;
   còn WebGIS đầy đủ (PostGIS backend đã có ở telemetry).
3. BPMN 2.0 + designer + runtime, PostgREST đã có; còn search/vector
   (OCR API còn, trang workspace đã cắt theo PR #216).
4. (iii) catalog/quality đã có; (iv) TLS/mTLS + OpenBao production-like,
   PKI 2 tầng, cert-manager/Velero/pgBackRest manifest + restore drill local;
   `insight-api` đã tách D/I khỏi OMS (còn dùng chung provider OMS giai đoạn
   chuyển tiếp).
5. PoF: third-party notices/full texts; SBOM container/platform; release.

### P2 - mở rộng

- NATS/WebSocket, WebGIS đầy đủ, NGSI-LD/Orion đầy đủ, WORM/ImmuDB,
  OpenMetadata, Superset, PWA tài xế.

## 10. Kết luận

OrderTower **đạt yêu cầu kỹ thuật tối thiểu** (4/4 dịch vụ lõi, có ứng dụng
H-P-D-I, 4 nguyên lý có bằng chứng lite), nhưng **chưa đạt trạng thái nộp bài
an toàn** vì `main`/release còn cũ (đang chuẩn bị v1.0.0). Khoảng trống kiến trúc
lớn nhất là Tier 2 chưa độc lập với OMS (insight-api import module OMS
in-process, đang trong giai đoạn chuyển tiếp): không tuyên bố "cắm-rút"
trong thuyết trình. Cần hoàn thành Phase 0 trước; Phase 1-3 đã xong và
merge vào dev, sau đó Phase 4-7 để đạt kiến trúc
3 tầng đầy đủ và điểm cao.
