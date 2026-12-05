<!-- SPDX-License-Identifier: Apache-2.0 -->
# Kiến trúc đích OLP PMNM 2026 - DX-OS Open-Core 3 tầng

> Tài liệu này mô tả **kiến trúc đích** để đáp ứng đề OLP PMNM 2026.
> Trạng thái hiện tại và khoảng trống xem `docs/olp-2026-mapping.md`.
> Kế hoạch triển khai xem `docs/olp-2026-workplan.md`.
> Bản demo hiện tại gộp Tier 2 và Tier 3 vào một web app `:3000`; các app
> tách rời `apps/workspace`/`apps/oms` chỉ là tùy chọn.

## Mục lục

- [1. Mục tiêu](#1-mục-tiêu)
- [2. Nguyên tắc thiết kế](#2-nguyên-tắc-thiết-kế)
- [3. Sơ đồ kiến trúc](#3-sơ-đồ-kiến-trúc)
- [4. Tier 1 - Thành phần và trách nhiệm](#4-tier-1---thành-phần-và-trách-nhiệm)
- [5. Tier 2 - Workspace H-P-D-I](#5-tier-2---workspace-h-p-d-i)
- [6. Tier 3 - OMS](#6-tier-3---oms)
- [7. Quyền sở hữu dữ liệu](#7-quyền-sở-hữu-dữ-liệu)
- [8. API và routing](#8-api-và-routing)
- [9. Triển khai](#9-triển-khai)
- [10. Bốn nguyên lý - cách hiện thực](#10-bốn-nguyên-lý---cách-hiện-thực)
- [11. Bảo mật và PII](#11-bảo-mật-và-pii)
- [12. Lộ trình chuyển đổi từ hiện trạng](#12-lộ-trình-chuyển-đổi-từ-hiện-trạng)
- [13. Quyết định công nghệ](#13-quyết-định-công-nghệ)
- [14. Definition of Done](#14-definition-of-done)
- [15. Rủi ro chính](#15-rủi-ro-chính)

## 1. Mục tiêu

OrderTower phải trở thành một mô hình DX-OS Open-Core thực hành gồm:

1. **Tier 1 - Nền tảng dịch vụ lõi headless**: PaaS không UI, cung cấp
   Identity/SSO, API Gateway, quản trị dữ liệu cấu trúc/phi cấu trúc,
   Workflow và các dịch vụ dùng chung.
2. **Tier 2 - Không gian năng lực số H-P-D-I**: ứng dụng minh họa giao diện
   cho Human, Process, Data, Intelligence; tiêu thụ API Tier 1.
3. **Tier 3 - Nền tảng kinh doanh số**: ứng dụng OMS/WMS/TMS cắm-rút, tiêu
   thụ dịch vụ lõi, không kéo nghiệp vụ vào Tier 1.

Đề chỉ yêu cầu **ít nhất một ứng dụng Tier 2**, nhưng mục tiêu của dự án là
có một workspace H-P-D-I đủ thực chất để kể câu chuyện chuyển đổi số, không
chỉ gắn nhãn OMS thành Tier 2.

## 2. Nguyên tắc thiết kế

1. **Phân tách theo tầng và theo quyền sở hữu dữ liệu.** Tier 1 không import
   module nghiệp vụ; Tier 2/3 không truy cập DB của Tier 1.
2. **Hợp đồng API là nguồn sự thật.** Mỗi tầng có OpenAPI/JSON Schema riêng;
   consumer chỉ dùng contract, không import mã nguồn nội bộ.
3. **Headless thật.** Tier 1 chỉ trả JSON/HTML? Không: chỉ JSON/OpenAPI,
   không có Next.js, không có trang quản trị UI; Keycloak admin là UI của
   thành phần ngoài, không tính là UI của OrderTower Core.
4. **Bất đồng bộ mặc định.** Giao tiếp cross-tier qua outbox + event bus;
   chỉ gọi đồng bộ khi cần phản hồi tức thời (approval, upload, đọc dữ liệu).
5. **Zero-Trust.** Không tin client, không tin mạng nội bộ; mọi request qua
   APISIX/WAF, mọi service có NetworkPolicy, secret lấy từ OpenBao.
6. **Open-source-first và OSI-approved.** Không dùng BSL/SSPL/RSAL cho thành
   phần phát hành; ngoại lệ copyleft (GPL/AGPL/MPL) phải chạy như service
   riêng và được khai báo trong `LICENSES.md` / `THIRD_PARTY_NOTICES.md`.
7. **Không overclaim.** Tính năng "lite" phải ghi rõ là lite trong README,
   slide và demo.

## 3. Sơ đồ kiến trúc

```text
+------------------------------------------------------------------+
| Tier 3 - Nền tảng Kinh doanh số                                  |
|  apps/oms (Next.js)          services/oms-api (NestJS)           |
|  apps/driver (PWA)           schema oms                          |
|  Orders - Inventory - Shipment - Return - Ticket - CRM           |
+-------------------------------+----------------------------------+
                                | REST + event
+-------------------------------v----------------------------------+
| Tier 2 - Không gian Năng lực số H-P-D-I                          |
|  apps/workspace (Next.js)                                        |
|  H: My Work - Notification - Drive - Wiki - Calendar/Kanban      |
|  P: Approval Center - BPMN Task - e-Office - Form Designer       |
|  D: BI - DX-Score - Cold Data - Lineage - Quality - WebGIS       |
|  I: Assistant - RAG Search - OCR - Agent Portal                  |
+-------------------------------+----------------------------------+
                                | REST + WebSocket
+-------------------------------v----------------------------------+
| Tier 1 - DX-OS Open-Core (headless PaaS)                         |
|  APISIX + Coraza WAF + TLS                                        |
|  core-api (NestJS)                                               |
|   Identity adapter (Keycloak) - Tenant - Workflow (BPMN)         |
|   Approvals - Audit hash chain/WORM - Storage - Notification     |
|   Search - Outbox - Event bus - Metrics - Secret                 |
|  Postgres core schema - SeaweedFS S3 - ClamAV - OpenBao          |
|  NATS JetStream - Meilisearch/Qdrant - Prometheus/Grafana        |
|  ArgoCD - Velero/pgBackRest                                       |
+------------------------------------------------------------------+
```

## 4. Tier 1 - Thành phần và trách nhiệm

### 4.1. Identity/SSO - Keycloak

- Realm `ordertower`; client `ordertower-web` (PKCE public),
  `ordertower-portal` (chưa dùng UI), `ordertower-service` (service account).
- Authorization Code + PKCE S256; access token ngắn hạn; refresh rotation.
- MFA TOTP bắt buộc cho admin/manager; WebAuthn là tùy chọn nâng cao.
- RBAC theo client role; claim `tenant_id`; ánh xạ role nghiệp vụ ở core.
- Không form đăng nhập trong core/workspace/oms; dùng hosted login Keycloak.
- API admin: `GET /api/core/identity/me`, `GET /api/core/tenants`,
  `POST /api/core/tenants` (chỉ admin), `POST /api/core/identity/revoke`.
- Service-to-service: client credentials + audience hẹp; không dùng token
  người dùng cho job hệ thống.

### 4.2. API Gateway - APISIX + WAF

- Route group:
  - `/realms`, `/resources` -> Keycloak.
  - `/api/core/*` -> core-api (OIDC bắt buộc, trừ public spec/health).
  - `/api/oms/*` -> oms-api (OIDC bắt buộc, trừ public tracking).
  - `/ws` -> realtime gateway.
  - `/api/public/*` -> public route, rate limit riêng.
- Plugin: `openid-connect`, `limit-req`, `request-id`, `response-rewrite`
  security headers, `proxy-rewrite`, health check upstream.
- WAF Coraza + OWASP CRS chạy trước API; chặn SQLi/XSS/RCE, không chặn
  PATCH/DELETE hợp lệ.
- TLS ở ingress; mTLS nội bộ giữa APISIX -> core/oms; HSTS.
- OpenAPI public: `/api/core/openapi.json` (không token); OMS spec cần token.
- Không publish cổng API trực tiếp ra host trong production; chỉ loopback
  cho debug local.

### 4.3. Dữ liệu có cấu trúc - PostgreSQL + PostgREST

- Schema `core` và `oms` tách biệt; role DB riêng; RLS theo `tenant_id`.
- Migration có version, chạy một lần; không đổi tên migration đã phát hành.
- Transaction cho nghiệp vụ; outbox trong cùng transaction.
- Audit hash chain; bảng append-only; verify endpoint; WORM/ImmuDB tùy chọn.
- **Auto API**: PostgREST trên các view read-only của schema `core`, JWT
  Keycloak + RLS, APISIX bảo vệ; OpenAPI sinh tự động.
- **Versioning/history**: bảng history + `valid_from/valid_to` cho thực thể
  cần temporal; snapshot đóng băng cho báo cáo.
- **Time-series/freeze**: bảng snapshot theo ngày; job đóng băng; semantic
  layer cho BI.
- **Bulk ingest**: endpoint/CLI nạp lô có idempotency key; validation và
  audit.

### 4.4. Dữ liệu phi cấu trúc - SeaweedFS + ClamAV

- Bucket theo tenant; object key có prefix; metadata trong `core.files`.
- Upload: giới hạn size/type -> ClamAV `INSTREAM` -> lưu S3 -> hash SHA-256 ->
  metadata -> audit -> index.
- File nhiễm bị chặn, đưa vào quarantine; fail-closed khi `CLAMAV_REQUIRED=1`.
- Signed URL ngắn hạn; quyền đọc theo tenant/role; soft delete + retention.
- Versioning tài liệu; e-Office approval; full-text extraction (PDF/DOCX)
  vào Postgres FTS/Meilisearch; OCR ảnh/PDF scan qua Tesseract.
- Form/report động: JSON Schema + `form-js`; render PDF/CSV; template có
  version.

### 4.5. Workflow - BPMN 2.0

- Engine: **`bpmn-engine`** (MIT) + `bpmn-js` (đội đã chọn, chạy song song với
  state machine JSON); Flowable 7 (Apache-2.0) chỉ là phương án đã xem,
  không dùng.
- Definition versioned; deploy qua API/CLI; instance pin version.
- Human task: claim/unclaim, complete, delegate, escalate, SLA timer.
- Service task: gọi core API/HTTP connector có allowlist.
- Gateway: exclusive/parallel; form gắn với task; comment/attachment.
- Approval là loại task đặc biệt: người xin không tự duyệt, từ chối phải có
  lý do, một approval chỉ dùng một lần.
- Audit mọi chuyển trạng thái; task inbox có filter theo vai/tenant.
- OMS giữ **domain state machine** cho vòng đời đơn; core workflow dùng cho
  quy trình cross-cutting (e-Office, onboarding, approval). Nếu muốn, có thể
  migrate order flow sang BPMN sau, nhưng không bắt buộc cho đề.

### 4.6. Dịch vụ lõi phụ

| Dịch vụ | Trách nhiệm |
|---|---|
| Audit | Append-only, hash chain SHA-256, verify, export, retention, PII mask |
| Approval | Generic request/approve/reject; policy theo type/role |
| Notification | Inbox theo user/role; WebSocket; read/unread; email hook tùy chọn |
| Tenant | Tenant registry, claim mapping, RLS context, onboarding |
| Outbox | Ghi event cùng transaction; relay có retry/dead-letter |
| Event bus | NATS JetStream; subject `order.*`, `file.*`, `workflow.*`, `audit.*` |
| Search | Meilisearch full-text; Qdrant vector; sync qua outbox |
| Storage | SeaweedFS S3 + ClamAV + metadata/version |
| Metrics | Prometheus; request-id; JSON log; OpenTelemetry trace |
| Secret | OpenBao KV/AppRole/TLS; rotate; audit device |
| Backup | pgBackRest + Velero + S3 versioning; restore drill |

### 4.7. Bằng chứng headless

- Core image không chứa Next.js/HTML; chỉ API JSON/OpenAPI.
- `core-api` khởi động độc lập, không cần OMS/workspace.
- Có SDK/CLI nhỏ hoặc curl examples cho consumer.
- Contract test: workspace/OMS chỉ gọi endpoint có trong OpenAPI core.
- `dependency-cruiser`/ESLint rule chặn import từ core sang OMS.

## 5. Tier 2 - Workspace H-P-D-I

> Phạm vi Tier 2 hiện tại đã rút gọn theo PR #216 (04/12/2026): chỉ còn
> Tổng quan + 4 trang (Việc của tôi, Phê duyệt, Phân tích, Trợ lý AI).
> Các trang drive/wiki/calendar/forms/search/agents/ocr/map/catalog/cold-data
> trong mục này là đích dài hạn, chưa có trong bản nộp.

### 5.1. H - Human

- `/workspace/my-work`: hợp nhất task workflow, approval, ticket, tài liệu.
- `/workspace/notifications`: inbox realtime, đánh dấu đã đọc.
- `/workspace/drive`: cloud drive cá nhân/phòng ban, upload/download,
  virus scan, version, chia sẻ.
- `/workspace/wiki`: knowledge base Markdown, tìm kiếm full-text.
- `/workspace/calendar`: lịch task/hạn giao; Kanban task.
- Tài xế: việc được giao, chụp ảnh bằng chứng; màn Tài xế nằm trong web app
  `:3000`, không tách PWA/app riêng (app native làm sau nộp).

### 5.2. P - Process

- `/workspace/approvals`: approval center dùng core approval.
- `/workspace/processes`: BPMN definitions, instances, task inbox, SLA.
- `/workspace/documents`: e-Office upload -> scan -> approval -> ký số ->
  publish -> notification -> audit.
- `/workspace/forms`: form designer + submission + report.
- `/workspace/admin/process`: deploy version, xem diff, rollback.

### 5.3. D - Data

- `/workspace/analytics`: BI forecast, anomaly, recommendation, DX-Score.
- `/workspace/cold-data`: archive runs, Parquet, cold query, retention.
- `/workspace/lineage`: phả hệ report -> metric -> source -> audit/archive.
- `/workspace/quality`: rule completeness/uniqueness/validity/timeliness.
- `/workspace/catalog`: data catalog, owner, description, tags.
- `/workspace/map`: WebGIS/PostGIS, twin đội xe, NGSI-LD.

### 5.4. I - Intelligence

- `/workspace/assistant`: chat có citation, guardrail, fallback luật.
- `/workspace/search`: full-text + semantic search (Qdrant).
- `/workspace/ocr`: upload ảnh/PDF scan -> OCR -> index.
- `/workspace/agents`: agent registry, tool permission, run history, cost,
  success rate, human-in-the-loop approval.
- Evaluation set + regression test cho câu trả lời AI.

### 5.5. Ứng dụng minh họa tối thiểu

Đề chỉ cần **ít nhất một ứng dụng H-P-D-I**. Tối thiểu phải có:

- Một workspace shell với 4 không gian H/P/D/I.
- Một luồng flagship: **upload tài liệu -> ClamAV -> BPMN duyệt -> thông báo ->
  audit -> full-text index -> AI tóm tắt/citation -> lineage**.
- Một dashboard D: BI + DX-Score + cold data + lineage.
- Một assistant I: tool read-only + citation + fallback luật.

## 6. Tier 3 - OMS

- `apps/oms` + `services/api` (`main.oms.ts`, deployable `oms-api`); schema `oms`.
- Giữ nghiệp vụ hiện có: orders 9 trạng thái, inventory 40 SKU, shipments,
  vehicles, drivers, returns, tickets, customers, channels, restricted flags.
- Dùng core API cho audit, file, approval, notification; không tự viết lại.
- Domain state machine cho order; workflow core chỉ cho approval/task.
- OpenAPI riêng; UI menu riêng; không lẫn với workspace.
- Deployable `oms-api` chạy từ cùng image `services/api` qua `APP_MODE=oms`.

## 7. Quyền sở hữu dữ liệu

| Dữ liệu | Chủ sở hữu | Schema/kho |
|---|---|---|
| Tenant, identity mapping, role | Core | `core` |
| Workflow definition/instance/task | Core | `core` |
| Approval, audit, notification, outbox | Core | `core` |
| File metadata, version, scan result | Core | `core` |
| Orders, inventory, shipment, return, ticket, customer | OMS | `oms` |
| Cold data, Parquet, manifest | Analytics | S3 + `analytics` |
| Vector embedding, conversation | Core/AI | Qdrant + `core` |
| Search index | Core | Meilisearch/Postgres FTS |

**Quy tắc:** không join trực tiếp giữa `core` và `oms`; dùng API/read model.
Báo cáo cross-domain dùng event/ETL vào `analytics`, không query OLTP chéo.

## 8. API và routing

### 8.1. Contract

- `packages/contracts/openapi/core.openapi.json` - public.
- `packages/contracts/openapi/oms.openapi.json` - cần token.
- `packages/contracts/schemas/*.json` - JSON Schema dùng chung.
- CI chạy `oasdiff`/contract test để chặn breaking change.

### 8.2. Gateway

```text
/realms, /resources              -> Keycloak
/api/core/openapi.json           -> public, không token
/api/core/health                 -> public
/api/core/*                      -> core-api, OIDC
/api/oms/openapi.json            -> OIDC
/api/oms/*                       -> oms-api, OIDC
/api/public/tracking             -> public, rate limit
/api/telemetry/readings          -> device key + rate limit
/ws                              -> realtime gateway (Centrifugo/Socket.IO)
```

### 8.3. Event

- Outbox table trong core/oms; relay publish NATS.
- Subject: `order.created`, `order.transitioned`, `file.uploaded`,
  `file.scanned`, `workflow.task.completed`, `approval.decided`,
  `audit.appended`, `telemetry.reading`.
- Consumer: notification, search index, lakehouse, embedding, metrics.
- Idempotency: `event_id` + consumer offset; retry/dead-letter.

## 9. Triển khai

### 9.1. Local/dev

- Docker Compose: 14 service mặc định (postgres, keycloak, apisix, waf,
  seaweedfs, clamav, mosquitto, core-api, oms-api, insight-api, db-migrate,
  postgrest-core, postgrest-oms, web); OpenBao + openbao-init ở profile
  `secrets`, Prometheus + Grafana ở profile `observability`. Các app
  `apps/workspace`/`apps/oms` là tùy chọn, không chạy mặc định.
- `make up` = `docker compose up -d`; `make up-build` rebuild.
- `make smoke` kiểm tra health/public/protected.
- `make reset` xóa volume và seed lại; không dùng trong vận hành thường.

### 9.2. Production/K8s

- ArgoCD app-of-apps cho toàn bộ platform; Kustomize overlays dev/staging/prod.
- NetworkPolicy default-deny; chỉ mở luồng cần thiết.
- TLS ingress; mTLS nội bộ; non-root, read-only root FS, drop ALL caps,
  seccomp RuntimeDefault.
- OpenBao production: TLS, AppRole, audit device, seal/unseal runbook.
- Velero + pgBackRest + S3 versioning; restore drill định kỳ.
- Prometheus/Grafana/OpenTelemetry; alert SLO; log tập trung.

## 10. Bốn nguyên lý - cách hiện thực

| Nguyên lý | Hiện thực | Bằng chứng |
|---|---|---|
| (i) Hot/cold + lakehouse | Archive đơn đóng ra Parquet/S3, manifest, DuckDB query, retention/purge, scheduler | Run archive, cold query, OLTP giảm, audit |
| (ii) IT/OT + twin | MQTT/HTTP telemetry, device registry, twin state, NGSI-LD, PostGIS/WebGIS | 5 xe, twin online/stale/offline, bản đồ |
| (iii) Governance + lineage | Catalog, quality rules, lineage report->source, data contract | Click lineage, quality dashboard |
| (iv) Zero-Trust + GitOps + recovery | TLS/mTLS, WAF, ClamAV, OpenBao, NetworkPolicy, PII, MFA, ArgoCD, Velero/pgBackRest | WAF block, EICAR, RLS, restore drill |

## 11. Bảo mật và PII

- Phân loại dữ liệu: public/internal/confidential/PII.
- PII mask ở public tracking, audit detail, log, export; chỉ role được phép
  xem đầy đủ.
- MFA admin/manager; session revoke; brute-force protection; password policy.
- RLS theo tenant; test 2 tenant; không tin `tenant_id` từ body.
- Upload: size/type allowlist, ClamAV fail-closed, quarantine, signed URL.
- WAF chặn injection; rate limit; security headers; CORS allowlist.
- Secret: OpenBao, không hardcode; rotate; scan secret trong CI.
- SAST/DAST/dependency scan; SBOM; vá lỗ hổng theo SLA.
- Audit bất biến; tách log ứng dụng và audit; retention theo chính sách.

## 12. Lộ trình chuyển đổi từ hiện trạng

1. **Modular hóa**: tách `libs/core`, `libs/oms`, `packages/contracts`; thêm
   rule chặn import chéo; giữ một deployable tạm thời.
2. **Tách deployable**: `core-api`, `oms-api`; schema `core`/`oms`; route
   APISIX; OMS gọi core qua HTTP/outbox.
3. **Workspace**: tách `apps/workspace` khỏi `apps/oms`; dựng H/P/D/I.
4. **Core nâng cao**: BPMN, PostgREST, search, event bus, WORM.
5. **Bốn nguyên lý**: archive/purge, telemetry/twin, catalog/quality,
   TLS/GitOps/DR.
6. **PoF + demo**: license, SBOM, CI, release, runbook 15 phút.

Chi tiết công việc và thứ tự xem `docs/olp-2026-workplan.md`.

## 13. Quyết định công nghệ

| Quyết định | Khuyến nghị | Lý do |
|---|---|---|
| BPMN engine | `bpmn-engine` (MIT) + state machine JSON | Đã chọn; Flowable chỉ là phương án đã xem |
| Auto API | PostgREST (MIT) | Sinh API từ DB + RLS, đúng yêu cầu |
| Event bus | NATS JetStream (Apache-2.0) | Nhẹ, OSI, đủ outbox/streaming |
| Search | Postgres FTS + Meilisearch (MIT) | Full-text; Qdrant cho vector |
| Vector DB | Qdrant (Apache-2.0) | RAG, semantic search |
| LLM | Cloudflare Workers AI (mặc định, dịch vụ bên thứ 3, key trong env) hoặc Ollama/vLLM tự host | Đúng phán BTC cho dùng API bên thứ 3; Ollama là lựa chọn tự host |
| OCR | Tesseract (Apache-2.0) | Self-host, đủ dùng |
| Cold query | DuckDB (MIT) + Parquet | Không cần Trino/Iceberg cho demo |
| BI | Giữ BI hiện tại; Superset (Apache-2.0) nếu cần dashboard ngoài | Không phá code đang tốt |
| Mobile | Màn Tài xế trong web app `:3000`; app native (React Native + Expo) làm sau nộp | Đủ "mobile" cho demo; không tách PWA/app riêng |
| Secrets | OpenBao (MPL-2.0) | Thay Vault BUSL |
| Cache | Valkey (BSD-3) nếu cần | Tránh Redis RSAL/SSPL |

## 14. Definition of Done

- [ ] 3 deployable Tier 1/2/3 chạy độc lập; core không UI.
- [ ] 4 dịch vụ lõi có demo và test.
- [ ] Tier 2 workspace H-P-D-I có luồng flagship.
- [ ] 4 nguyên lý có bằng chứng chạy được.
- [ ] PoF: license/SPDX/SBOM, public repo/main, build from source CI,
      README/CHANGELOG/bug tracker.
- [ ] Demo 15 phút + slide + video + public URL.
- [ ] `docker compose up -d --build` từ clone sạch; `make smoke` pass.
- [ ] Không overclaim; tài liệu ghi rõ giới hạn.

## 15. Rủi ro chính

1. **Tách DB gây distributed transaction**: dùng outbox/saga, giữ order flow
   trong OMS, core workflow cho quy trình cross-cutting.
2. **BPMN migration phá luồng đơn**: chạy song song, adapter, test hồi quy.
3. **License**: tránh BSL/SSPL/RSAL; kiểm tra image trước khi thêm.
4. **Scope creep**: không phủ hết 7 lớp; ưu tiên 5 khối bắt buộc.
5. **Demo quá tải**: reset seed, pre-warm Keycloak/ClamAV, video dự phòng.
