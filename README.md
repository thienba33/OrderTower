<!-- SPDX-License-Identifier: Apache-2.0 -->
<p align="center">
  <img src="apps/web/public/ordertower_logo.png" alt="OrderTower Logo" width="200">
</p>


<p align="center">
  <strong>Nền tảng nguồn mở điều hành đơn hàng và logistics</strong>
</p>

<p align="center">
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-Apache_2.0-blue.svg" alt="License: Apache 2.0">
  </a>
  <a href="https://github.com/thienba33/OrderTower">
    <img src="https://img.shields.io/badge/GitHub-OrderTower-black.svg" alt="GitHub">
  </a>
  <a href="CHANGELOG.md">
    <img src="https://img.shields.io/badge/Version-0.2.0-green.svg" alt="Version 0.2.0">
  </a>
  <a href="REUSE.toml">
    <img src="https://img.shields.io/badge/REUSE-compliant-brightgreen.svg" alt="REUSE Compliant">
  </a>
</p>

---

## Mục lục

- [Ý tưởng bài toán](#ý-tưởng-bài-toán)
- [Giải pháp kỹ thuật](#giải-pháp-kỹ-thuật)
- [Kiến trúc hệ thống](#kiến-trúc-hệ-thống)
- [Tính năng chính](#tính-năng-chính)
- [Dữ liệu mẫu và Hồ sơ PoF](#dữ-liệu-mẫu-và-hồ-sơ-pof)
- [Cấu trúc dự án](#cấu-trúc-dự-án)
- [Công nghệ sử dụng](#công-nghệ-sử-dụng)
- [Cài đặt và chạy thử](#cài-đặt-và-chạy-thử)
- [Tài liệu](#tài-liệu)
- [Đóng góp](#đóng-góp)
- [Giấy phép](#giấy-phép)
- [Liên hệ](#liên-hệ)

---

## Ý tưởng bài toán

### Vấn đề cần giải quyết

Các doanh nghiệp nhỏ và hộ kinh doanh bán hàng đa kênh (vận hành 1 kho hàng và 1 đội xe nhỏ) thường xử lý đơn bằng file rời, tin nhắn riêng và giấy tờ thủ công, dẫn đến:

1. **Đơn trùng lặp và sai địa chỉ**: Tiếp nhận từ nhiều kênh (Chat, Web, Điện thoại) thiếu kiểm tra trùng mã và độ tin cậy địa chỉ giao nhận.
2. **Tồn kho cập nhật chậm**: Khó kiểm soát số tồn khả dụng thực tế sau khi giữ hàng cho các đơn đang xử lý.
3. **Quy trình thiếu thống nhất và khó truy vết**: Không có nhật ký thay đổi bất biến hay cơ chế phê duyệt khi sửa đơn nhạy cảm.
4. **Điều phối thủ công và thiếu minh bạch**: Khách hàng và quản lý khó theo dõi trạng thái giao nhận, tỷ lệ hoàn hàng hay cảnh báo thiếu hàng sớm.

### Đối tượng người dùng

| Vai trò | Nhu cầu vận hành |
|---------|-------------------|
| **Điều phối viên** | Tiếp nhận đơn, chia việc telesale/kho, điều xe, xử lý hoàn tiền |
| **Nhân viên kho** | Theo dõi tồn kho khả dụng theo SKU, đóng gói đơn được phân công |
| **Nhân viên CSKH** | Xác minh địa chỉ, ghi nhận cuộc gọi, quản lý ticket và đề xuất hoàn hàng/hạn chế |
| **Tài xế** | Xem các chuyến giao được phân công cho chính mình, giao/báo thất bại kèm ảnh bằng chứng |
| **Quản lý** | Phê duyệt các điểm nhạy cảm (sửa đơn đóng, hoàn hàng, cờ hạn chế, đề xuất BI), theo dõi DX-Score |
| **Quản trị viên** | Giám sát audit log nối chuỗi hash, định nghĩa luồng workflow và phân quyền |
| **Khách hàng mô phỏng** | Tra cứu tiến độ đơn hàng công khai bằng mã đơn và số điện thoại |

---

## Giải pháp kỹ thuật

### Tổng quan giải pháp

**OrderTower** được thiết kế cho cuộc thi **Olympic Tin học Sinh viên Việt Nam 2026 — Khối Phần mềm nguồn mở** (chủ đề **DX-OS Open-Core**), định vị theo **3 tầng** của đề:

- **Tầng 1 - DX-OS Open-Core (Platform Layer):** Lõi nền tảng chạy ngầm, không UI, cung cấp định danh/SSO/RBAC (Keycloak + `AuthGuard`/`RolesGuard`), API Gateway (Apache APISIX + WAF), cơ sở dữ liệu quan hệ (PostgreSQL 16), Workflow engine đọc định nghĩa JSON có phiên bản, Audit log nối chuỗi SHA-256, Phê duyệt dùng chung và Dịch vụ dữ liệu phi cấu trúc (SeaweedFS S3 + ClamAV). Tầng 1 không tách rời khỏi nghiệp vụ logistics: RBAC lõi chỉ nhận 7 vai logistics (`services/api/src/auth/roles.ts`); lõi gọi ngược OMS qua `/internal/orders` (`services/api/src/oms-client/oms-client.service.ts`); lõi đẩy định nghĩa BPMN đã import và version active sang OMS qua `/internal/workflow` (`services/api/src/workflow/workflow-definition.internal.controller.ts`).
- **Tầng 2 - DX-OS Workspace:** Không gian làm việc trong cùng web app `:3000`, điểm vào `/workspace`. Sidebar gom theo chức năng, không chia nhóm H/P/D/I: 5 mục gồm trang Tổng quan (`/workspace`) và 4 trang con là Việc của tôi (`/workspace/my-work`), Phê duyệt (`/workspace/approvals`), Phân tích (`/workspace/analytics`) và Trợ lý AI (`/workspace/assistant`), dùng API thật của Tầng 1. `fleet-twin` là nghiệp vụ vận tải thuộc Tier 3.
- **Tầng 3 - OrderTower OMS:** Ứng dụng nghiệp vụ đơn hàng/logistics: đơn 9 trạng thái, tồn kho, giao nhận, hoàn hàng, CSKH. Đây là ứng dụng Tier 3 tiêu thụ dịch vụ lõi, không phải nền tảng.

> **Trạng thái OLP 2026:** xem `docs/olp-2026-mapping.md` (đối chiếu đề),
> `docs/olp-2026-workplan.md` (kế hoạch) và
> `docs/olp-2026-target-architecture.md` (kiến trúc đích 3 tầng).
> `core-api`/`oms-api` đã tách deployable; UI Tier 2 nằm trong
> `/workspace/*` của web app `:3000`.
> Dữ liệu đã tách schema: bảng lõi ở schema `core`, bảng OMS ở `oms`,
> `public` chỉ còn `schema_migrations`; `DB_SEARCH_PATH` khác nhau cho từng
> API; OMS dùng role DML-only `ordertower_oms`. Database vật lý đã tách:
> `ordertower_core` cho Tier 1 và `ordertower_oms` cho Tier 3; `db-migrate`
> chạy migration/RLS một lần cho từng DB trước khi API khởi động.
> Audit + notifications + approvals + storage + workflow của OMS đi qua
> CoreClient HTTP; core đọc OMS qua `OmsClient` HTTP. Hàng đợi
> `oms.workflow_compensations` bù trừ order/workflow bền vững qua restart.
> Các app UI tách rời (`apps/workspace`, `apps/oms`) là tùy chọn, không chạy
> mặc định; demo dùng một web app `:3000`.

### Điểm nổi bật của giải pháp

| Đặc điểm | Mô tả |
|----------|-------|
| **Workspace (Tier 2)** | Một web app `:3000`: sidebar có 20 mục, gom thành 2 mục lớn là Nghiệp vụ (Tier 3) và Không gian làm việc (Tier 2); Không gian làm việc có 5 mục gồm trang Tổng quan và 4 trang con là Việc của tôi, Phê duyệt, Phân tích, Trợ lý AI |
| **Tách Tier 1 / Tier 3** | `core-api` (Tier 1) chỉ nạp CoreModule; `oms-api` (Tier 3) chỉ nghiệp vụ; `insight-api` (Tier 2) cho BI/catalog/archive/assistant/telemetry; cùng image chạy `APP_MODE=all\|core\|oms\|insight`; `libs/core`/`libs/oms`/`libs/insight` + `dependency-cruiser`; WAF route theo path; schema `core`/`oms` + role DB DML-only cho OMS |
| **Workflow định nghĩa bằng tệp** | Engine riêng trong `services/api/src/workflow/` đọc `order-flow.v3.json` (9 trạng thái, 10 chuyển trạng thái), tách khỏi code nghiệp vụ; BPMN 2.0 export/import persist, BPMN runtime `bpmn-engine`, đồng bộ definition/active sang OMS, uỷ quyền task |
| **PostgREST read-only** | Hai PostgREST `:3004`/`:3005` expose view tổng hợp schema `api`; role `ordertower_read` chỉ SELECT, không PII; APISIX `/api/auto/{core,oms}/*` xác thực JWT và lọc tenant qua `api.set_tenant()` |
| **5 rào chắn & 5 điểm duyệt** | Rào chắn backend kiểm tra trùng mã, tồn kho, độ tin cậy địa chỉ, hướng đóng đơn, phê duyệt sửa đơn đã đóng |
| **Audit log bất biến** | Mọi thao tác quan trọng ghi vào `audit_log` nối chuỗi hash SHA-256; trigger DB chặn UPDATE/DELETE/TRUNCATE (WORM); `/api/audit/verify` kiểm chứng chuỗi, `/api/audit/search` tra cứu; checkpoint định kỳ ra S3 primary + replica kèm SHA-256, Object Lock tùy chọn (`AUDIT_WORM_OBJECT_LOCK`) để đối chiếu off-site |
| **Bảo mật đa lớp** | Đăng nhập PKCE S256 qua Keycloak (token trong cookie `httpOnly`), MFA TOTP cho admin/manager, service account `ordertower-service` (client_credentials), standard token exchange V2, user admin API, APISIX gateway và kiểm tra vai trò `@Roles` (`RolesGuard`) ở API; profile TLS/mTLS nội bộ (`compose.tls.yaml`) |
| **Tenant/RLS** | Claim `tenant_id` (fallback `default`), `tenant_id` trên bảng nghiệp vụ, trigger gán tenant và `FORCE ROW LEVEL SECURITY` trên Postgres runtime; audit giữ chuỗi hash toàn cục |
| **Observability** | JSON access log kèm `requestId`/`tenantId`, `/api/metrics`, Prometheus + Grafana, backup/restore PostgreSQL và GitOps manifest |
| **OpenBao** | Dev: KV v2 `secret/ordertower` cho DB/S3/Keycloak/demo. Profile TLS: Raft storage, HTTPS, AppRole `ordertower-api`, audit file declarative, unseal/init script; API đọc secret qua AppRole, fallback env khi tắt (MPL 2.0) |
| **Automation nội bộ** | Scheduler 15s/60s/24h: outbox relay có retry/dead-letter, SLA scan tạo notification/escalation, lakehouse archive theo retention; audit outbox publisher 5s; run log + console admin |
| **Telemetry/WebGIS** | HTTP ingest + MQTT Mosquitto, twin/NGSI-LD, PostGIS `Point(4326)` + GIST, GeoJSON `/api/telemetry/map`, bản đồ đội xe trên workspace |
| **Zero-Trust/GitOps** | core-api/oms-api chỉ loopback ở compose; role DB DML-only cho OMS; K8s manifest core-api/oms-api/web + TLS ingress + NetworkPolicy default-deny; PKI 2 tầng + cert-manager/Velero/pgBackRest manifest; ArgoCD Application; cookie `Secure` theo env |
| **Trợ lý AI** | Agent hội thoại: OpenAPI tool catalog, lịch sử server-side, tìm/chi tiết đơn, đội xe, timeline, shipment, SLA, duyệt, tồn kho, cold data; **draft nhập kho + confirmation gate**; citation, redaction PII, metrics/alert, fallback luật, Qwen 27B |
| **Lưu trữ file kiểm dịch** | Ảnh bằng chứng giao hàng và chứng từ tải qua API lưu trên SeaweedFS S3, quét ClamAV qua giao thức `INSTREAM`; versioning theo `documentId`, signed URL ngắn hạn và retention xóa mềm + xóa object |
| **Hợp đồng API** | Snapshot OpenAPI Tier 1/Tier 3 + JSON Schema audit/order/workflow/file trong `packages/contracts`; test so spec với snapshot, cập nhật có kiểm soát |
| **Nguồn mở chuẩn PoF** | Giấy phép Apache 2.0, kiểm tra REUSE/SPDX trong CI, đầy đủ `CHANGELOG.md`, `LICENSES.md` và SBOM CycloneDX 1.7 |
| **Kiểm thử & CI** | 101 suite / 1097 test API (gồm persistence, RLS, assistant, auth/PII/TLS, ticket queue, dispatch waves, call stats), typecheck/build/lint web/workspace/oms; CI chạy reuse, API, web, docker build và compose |

---

## Kiến trúc hệ thống

### Luồng vận hành giữa các thành phần

```text
Tier 3  Ứng dụng nghiệp vụ OMS
        apps/web (/orders, /warehouse, /distribution, /customer-care, ...)
             │
             ▼
        oms-api (:3002) ──▶ PostgreSQL 16 (:5432)
             │
             ├──▶ SeaweedFS S3 (:8333)
             └──▶ ClamAV (:3310, INSTREAM)

Tier 2  Không gian làm việc
        apps/web (/workspace, /workspace/my-work, /workspace/approvals,
                  /workspace/analytics, /workspace/assistant)
             │
             ▼
        dùng API Tier 1 (core-api) và API đọc của OMS

Tier 1  DX-OS Open-Core (headless)
        Apache APISIX (:9080) + WAF
          ├── /api/audit, /api/approvals, /api/workflow, /api/files,
          │   /api/notifications, /api/metrics, /api/health → core-api (:3001)
          └── các route còn lại → oms-api (:3002)
        Keycloak (:8080) ◀── JWKS ─── core-api/oms-api
        Workflow · Audit · Approvals · Storage · Notification · Metrics
```

> `core-api` chỉ nạp module lõi; `oms-api` nạp nghiệp vụ OMS. Hai API dùng
> hai database vật lý riêng: core đọc/ghi `ordertower_core` (schema `core`),
> OMS đọc/ghi `ordertower_oms` (schema `oms`). OMS dùng role `ordertower_oms`
> chỉ DML, không chạy migration/RLS; `db-migrate` áp DDL/RLS một lần cho từng
> DB. Audit OMS đi qua `oms.audit_outbox` + HTTP ingest, notifications,
> approvals, storage, workflow instance đi qua CoreClient thay vì đọc/ghi
> trực tiếp. OMS không còn đọc/ghi dữ liệu bảng core; core đọc OMS qua
> OmsClient cho workflow task/storage. Compensation order/workflow nằm trong
> `oms.workflow_compensations` và retry qua restart.

- **Workflow engine:** Hiện tại dùng mô-đun Workflow trong
  `services/api/src/workflow/`, đọc tệp JSON có phiên bản để kiểm soát
  chuyển trạng thái hợp lệ và ghi nhận lịch sử/người duyệt. Đây là
  **domain state machine** đủ cho đề; đã có BPMN 2.0 export/import persist,
  designer view và BPMN runtime `bpmn-engine` song song; order-flow vẫn chạy
  state machine JSON.
- **Phạm vi hiện tại:** Lớp BI (`services/api/src/bi/`) chạy ở mức pilot
  bằng quy tắc xác định; chuẩn hóa địa chỉ dùng bảng địa danh 3 tỉnh
  (`address`); assistant dùng tool-calling + fallback luật, có thể cấu hình
  Cloudflare/OpenAI-compatible/Ollama. UI Tier 2 đã tách vào
  `apps/web/app/workspace/*`; `apps/driver` và `packages/shared` vẫn là
  khung, tách thành app/package riêng thuộc Phase 4.

Xem phân tích chi tiết các mô-đun, migration và giới hạn đã biết tại [docs/architecture.md](docs/architecture.md).

---

## Tính năng chính

### Không gian làm việc (Tier 2)

Không gian làm việc có 5 mục trong cùng web app `:3000`:

- **Tổng quan:** `/workspace` là trang tổng quan của không gian.
- **Việc của tôi:** `/workspace/my-work` hợp nhất việc được giao, phê duyệt, ticket, thông báo và tài liệu.
- **Phê duyệt:** `/workspace/approvals` duyệt/từ chối các yêu cầu, người xin không tự duyệt.
- **Phân tích:** `/workspace/analytics` (BI/DX-Score, dự báo, phát hiện bất thường, đề xuất hành động, phả hệ dữ liệu).
- **Trợ lý AI:** `/workspace/assistant` hoặc widget nổi, có citation, guardrail và fallback luật.

### Luồng đơn hàng và kho

- Vòng đời đơn **9 trạng thái**: `Mới tạo` → `Đã kiểm tra` → `Chờ kho` → `Đang đóng gói` → `Chờ điều xe` → `Đang giao` → `Đã giao` → `Hoàn` / `Hủy`.
- Tồn kho **40 SKU**, hiển thị tồn khả dụng (tổng tồn trừ lượng đang giữ chỗ cho đơn), chặn chuyển kho khi thiếu hàng.
- Kiểm tra độ tin cậy địa chỉ (ngưỡng tối thiểu 70/100) và quản lý hàng đợi phê duyệt cho các thao tác nhạy cảm.

### Giao nhận, CSKH và tra cứu công khai

- Quản lý **Xe**, **Tài xế** và **Shipment** (5 trạng thái), giới hạn dữ liệu để tài xế chỉ xem và thao tác trên đơn/chuyến của chính mình, hỗ trợ tải ảnh bằng chứng giao hàng (`proofPhotoFileId`).
- Quản lý **Hoàn hàng**, **Phân công telesale/kho**, **Nhật ký cuộc gọi**, **Cờ hạn chế** và **Ticket CSKH** (kèm 4 KPI thời gian thực).
- Trang **Theo dõi đơn hàng** công khai (`/tracking` qua `GET /api/public/tracking`) cho phép tra cứu bằng mã đơn và SĐT mà không lộ dữ liệu nội bộ.

### Lớp BI pilot và DX-Score v1

- Dự báo nhu cầu bán theo SKU và kênh dựa trên lịch sử giao hàng.
- Phát hiện 3 loại bất thường theo ngưỡng đóng băng (tồn kho dưới 7 ngày, tỷ lệ hoàn kênh cao, cầu tăng đột biến), sinh đề xuất hành động kèm số liệu đầu vào để Quản lý duyệt/từ chối và ghi phản hồi kết quả thực tế.
- Tính điểm chuyển đổi số **DX-Score v1** theo 4 trục **H-P-D-I** từ log vận hành thật và lưu snapshot.

---

## Dữ liệu mẫu và Hồ sơ PoF

### Dữ liệu mẫu tự tạo (ẩn danh)

API tự động kiểm tra và nạp dữ liệu mẫu khi bảng còn trống (sinh xác định từ `scripts/generate-sample-data.mjs`):

| Thành phần | Quy mô | Ghi chú |
|------------|--------|---------|
| Kho sản phẩm | 40 SKU | Gồm 11 SKU gốc và 29 SKU mở rộng có giá tham khảo |
| Đơn hàng mẫu | 120 đơn | 8 đơn demo (`DH-1001`..`DH-1008`) + 112 đơn lịch sử (`LS-1001`..`LS-1112`) trong 28 ngày |
| Giao nhận & hoàn | 5 xe, 5 tài xế, 3 kênh | Kèm 78 shipment, 151 sự kiện giao hàng và 13 đơn trả hàng lịch sử |
| Ticket CSKH | 14 ticket | Mẫu đóng băng (`YC-018`..`YC-031`) phục vụ màn Chăm sóc khách hàng |

### Hồ sơ PoF (Point of Failure)

- **Giấy phép:** Apache License 2.0 toàn văn tại [LICENSE](LICENSE), bản quyền tại [NOTICE](NOTICE), khai báo SPDX trong tệp mã và kiểm tra bằng `reuse lint` trong CI. Đề gọi **PoF = Point of Failure** (50 điểm), không phải “Proof of Freedom”.
- **SBOM & Phụ thuộc:** Bảng kê khai giấy phép tại [LICENSES.md](LICENSES.md) cùng 2 tệp SBOM CycloneDX 1.7 sinh từ lockfile bằng `@cyclonedx/cyclonedx-npm`: [sbom/api.cyclonedx.json](sbom/api.cyclonedx.json) (572 thành phần) và [sbom/web.cyclonedx.json](sbom/web.cyclonedx.json) (363 thành phần).
- **Phát hành mở:** Theo SemVer, định dạng `.tar.gz` kèm checksum `SHA256SUMS` qua [scripts/make-release.sh](scripts/make-release.sh).
- **Third-party:** Notice giấy phép tại [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md); GPL/AGPL/MPL chạy service/tool riêng, không link vào mã Apache-2.0.
- **Đối chiếu đề:** [docs/olp-2026-mapping.md](docs/olp-2026-mapping.md) · [docs/olp-2026-workplan.md](docs/olp-2026-workplan.md) · [docs/demo-final-runbook.md](docs/demo-final-runbook.md).

---

## Cấu trúc dự án

```text
OrderTower/
├── apps/
│   ├── web/                       # Next.js 14: Tier 2 (/workspace) + Tier 3 OMS + tài xế (/driver)
│   └── driver/                    # Khung mở rộng ứng dụng tài xế riêng (chưa tách ở bản 0.1.0)
├── services/
│   └── api/                       # NestJS: core-api + oms-api, CoreClient, schema core/oms/public
│       └── src/
│           ├── core/              # CoreModule + CoreAppModule (Tier 1, không OMS)
│           ├── oms/               # OmsModule + OmsAppModule (Tier 3)
│           ├── main.core.ts       # Entrypoint core-api :3001
│           ├── main.oms.ts        # Entrypoint oms-api :3003 (host) / :3002 (container)
│           ├── auth/              # Xác thực JWT Keycloak (JWKS) + phân quyền RBAC (RolesGuard)
│           ├── workflow/          # Engine riêng + định nghĩa luồng JSON có phiên bản
│           ├── audit/             # Nhật ký nối chuỗi hash SHA-256 + verify endpoint
│           ├── approvals/         # Luồng phê duyệt dùng chung
│           ├── storage/           # Dịch vụ file dùng chung qua SeaweedFS S3 + ClamAV
│           ├── orders/            # Đơn hàng, rào chắn nghiệp vụ
│           ├── inventory/         # Tồn kho 40 SKU
│           ├── shipments/         # Điều xe, giao nhận, sự kiện giao hàng
│           ├── tickets/           # Ticket CSKH tối thiểu
│           ├── bi/                # Lớp BI pilot + DX-Score v1
│           ├── automation/        # Scheduler, outbox relay, SLA scan, run log
│           ├── assistant/         # Trợ lý AI RAG nhẹ, citation, fallback luật
│           ├── notifications/     # Hộp thư theo vai + đánh dấu đã đọc
│           ├── seed/              # Nạp dữ liệu lịch sử 112 đơn
│           └── db/                # Kết nối Postgres + 60 file migration SQL
├── packages/
│   └── shared/                    # Khung kiểu dùng chung (chưa tách ở bản 0.1.0)
├── infra/                         # Keycloak realm, APISIX standalone, Postgres init, GitOps
├── sbom/                          # CycloneDX SBOM cho API và Web
├── seeds/                         # Dữ liệu mẫu minh họa cũ (API tự seed từ src/**/data/)
├── docs/                          # architecture, ADR, OLP 2026 mapping/workplan, demo runbook
├── scripts/                       # generate-sample-data, make-release, smoke-test, backup/restore
├── compose.yaml                   # 14 dịch vụ chạy mặc định (core-api + oms-api + insight-api + web + db-migrate); thêm 4 dịch vụ theo profile: secrets (openbao, openbao-init), observability (prometheus, grafana)
├── Makefile                       # up/up-build/down/reset/build/smoke/lint/release
├── CHANGELOG.md                   # Lịch sử phiên bản
├── CONTRIBUTING.md                # Hướng dẫn đóng góp và chuẩn PoF
└── LICENSES.md                    # Bảng kê khai giấy phép thành phần
```

---

## Công nghệ sử dụng

### Backend & Platform (Tầng 1 & API)

| Thành phần | Công nghệ | Phiên bản |
|------------|-----------|-----------|
| **API Framework** | NestJS + TypeScript | 12.4.2 / 5.9.3 |
| **BPMN XML** | `fast-xml-parser` | `5.12.1` |
| **BPMN runtime** | `bpmn-engine` | `26.0.6` |
| **Database** | PostgreSQL (`pg`) | 16 / `8.23.1` |
| **Identity / SSO** | Keycloak + `jose` (JWKS) | 26.8.1 / `6.2.17` |
| **API Gateway** | Apache APISIX (standalone) | 3.19.0-debian |
| **Object Storage** | SeaweedFS (`weed mini`) + `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` | 4.51 / `3.1177.0` / `3.1183.0` |
| **Antivirus Scan** | ClamAV (`INSTREAM` TCP :3310) | `stable` |
| **Testing** | Jest (`--experimental-vm-modules`) + `pg-mem` | 30.5.2 |

### Frontend Web (Tầng 2 Workspace + Tầng 3 OMS)

| Thành phần | Công nghệ | Phiên bản |
|------------|-----------|-----------|
| **Framework** | Next.js (App Router) | 14.2.35 |
| **UI Library** | React + Lucide Icons | 18.3.1 / 0.454.0 |
| **Language** | TypeScript | 5.6.3 |
| **Styling** | Tailwind CSS | 3.4.17 |

---

## Cài đặt và chạy thử

OrderTower chạy trọn bộ bằng Docker Compose: 14 dịch vụ mặc định, không cần cài thêm gì ngoài Docker, Git và (chỉ khi chạy riêng từng app) Node.js.

### Yêu cầu hệ thống

- **Docker** và **Docker Compose** (Docker Desktop trên Windows/macOS, Docker Engine trên Linux)
- **RAM:** cấp ít nhất 6GB cho Docker. Trên Windows dùng WSL2 thì đặt trong file `.wslconfig` (xem mục Xử lý sự cố)
- **Git**
- **Node.js `>= 22`** và **npm** (chỉ khi chạy hoặc kiểm tra riêng từng app không qua Docker)
- Các cổng sau phải trống trên máy: 3000 (web), 9080 (APISIX), 8081 (Keycloak Admin Console), 55432 (PostgreSQL), 8333 (SeaweedFS S3), 1883 (Mosquitto), 3310 (ClamAV), 8090 (WAF), 3004/3005 (PostgREST, chỉ loopback), 3008 (insight-api, chỉ loopback), 3001 (core-api, chỉ loopback), 3003 (oms-api, chỉ loopback). Prometheus 9090, Grafana 3002 và OpenBao 8200 chỉ chạy khi bật profile tương ứng

### 1. Clone repo

```bash
git clone https://github.com/thienba33/OrderTower.git
cd OrderTower
```

### 2. Lập file `.env`

```bash
cp .env.example .env
```

Mở `.env` và điền các biến sau trước khi khởi động. File `.env` đã nằm trong `.gitignore`, không commit file này.

Bắt buộc phải điền (đang để trống trong `.env.example`, stack không chạy được nếu thiếu):

- `POSTGRES_ADMIN_PASSWORD`, `ORDERTOWER_DB_PASSWORD`, `KEYCLOAK_DB_PASSWORD`
- `KEYCLOAK_ADMIN_USERNAME`, `KEYCLOAK_ADMIN_PASSWORD`
- `ORDERTOWER_DEMO_PASSWORD` (mật khẩu chung cho 18 tài khoản demo)

Có sẵn giá trị mẫu nhưng phải thay trước khi chạy:

- `INTERNAL_API_TOKEN` (đặt chuỗi ngẫu nhiên dài; core-api và oms-api dùng cùng giá trị)
- `ORDERTOWER_SERVICE_CLIENT_SECRET`
- `ORDERTOWER_READ_DB_PASSWORD`
- Mật khẩu trong `DATABASE_URL`, `OMS_DATABASE_URL` và `OMS_MIGRATIONS_DATABASE_URL` phải khớp với `ORDERTOWER_DB_PASSWORD` (ghi dạng URL-encoded)

Có giá trị mặc định dùng được ngay cho demo local, không cần sửa:

- `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`
- `GRAFANA_ADMIN_USER` / `GRAFANA_ADMIN_PASSWORD` (`admin`)
- `OPENBAO_ROOT_TOKEN` (`dev-root-token`, chỉ dùng cho dev/demo)
- `CLAMAV_ENABLED=true`, `AUTOMATION_ENABLED=1`, `ASSISTANT_AI_PROVIDER=cloudflare` và các biến AI/telemetry còn lại (để trống thì dùng fallback luật hoặc giá trị mặc định)

### 3. Build toàn bộ image

```bash
make build
```

Lệnh này chạy `docker compose build` cho mọi image (web, core-api, oms-api, insight-api, db-migrate, waf, postgres).

### 4. Khởi động stack

```bash
make up-build
```

Lệnh này chạy `docker compose up -d --build`: build lại image rồi khởi động toàn bộ stack ở chế độ nền.

Mặc định chạy 14 dịch vụ: `postgres`, `db-migrate`, `postgrest-core`, `postgrest-oms`, `keycloak`, `apisix`, `mosquitto`, `seaweedfs`, `clamav`, `core-api`, `oms-api`, `waf`, `web`, `insight-api`. Trong đó `db-migrate` chỉ chạy migration một lần rồi dừng (trạng thái exited là bình thường).

4 dịch vụ còn lại chỉ chạy khi bật profile (xem `compose.yaml`):

- Profile `secrets`: `openbao`, `openbao-init`
- Profile `observability`: `prometheus`, `grafana`

Ví dụ chạy kèm profile observability:

```bash
COMPOSE_PROFILES=observability docker compose up -d
```

### 5. Chờ stack lên

Lần đầu chạy mất vài phút. Keycloak khởi động lạnh khoảng 9 phút (Quarkus + Liquibase + nạp realm), đừng restart giữa chừng; `clamav` cũng cần thời gian tải cơ sở dữ liệu chữ ký. Kiểm tra trạng thái bằng:

```bash
docker compose ps
docker compose logs -f web
```

Dừng xem log bằng Ctrl+C. Khi `web`, `core-api`, `oms-api` và `keycloak` đều healthy thì chuyển sang bước tiếp theo.

### 6. Kiểm tra smoke

```bash
make smoke
```

Lệnh này chạy `bash ./scripts/smoke-test.sh`, kiểm tra không cần token: health của core-api, oms-api, insight-api, gateway APISIX, web, PostgREST, tra cứu công khai và route protected trả 401 khi không có token. Script chờ tối đa 90 giây cho mỗi endpoint (`WAIT_SECONDS`, mặc định 90).

### 7. Đăng nhập demo

Mở http://localhost:3000, trình duyệt chuyển sang trang đăng nhập Keycloak. Đăng nhập bằng một trong 18 tài khoản demo; mật khẩu chung nằm trong `.env` ở biến `ORDERTOWER_DEMO_PASSWORD`.

| Tài khoản | Vai | Ghi chú |
|---|---|---|
| `demo.dispatcher` | Điều phối viên | Dùng cho luồng chính: tạo đơn, điều xe |
| `demo.warehouse-staff` | Nhân viên kho | Đóng gói, tồn kho |
| `demo.customer-service` | CSKH | Ticket, cuộc gọi, hoàn hàng |
| `demo.driver` | Tài xế | Chỉ thấy chuyến của mình |
| `demo.customer` | Khách hàng mô phỏng | Tra cứu đơn |
| `demo.manager` | Quản lý | Duyệt, BI/DX-Score; yêu cầu TOTP |
| `demo.admin` | Quản trị viên | Audit, workflow; yêu cầu TOTP |

`demo.manager` và `demo.admin` yêu cầu xác thực TOTP (MFA); muốn đi luồng chính nhanh thì dùng tài khoản không MFA như `demo.dispatcher`.

Không cần đăng nhập: tra cứu đơn công khai ở http://localhost:3000/tracking (ví dụ mã `DH-1001`, SĐT `0901234501`).

### 8. Kiểm chứng nhanh

| Địa chỉ | Thấy gì |
|---------|---------|
| http://localhost:3000 | Trang Tổng quan sau khi đăng nhập; sidebar có 20 mục, gom thành 2 mục lớn là Nghiệp vụ và Không gian làm việc |
| http://localhost:3000/workspace | Không gian làm việc: trang Tổng quan + 4 trang Việc của tôi, Phê duyệt, Phân tích, Trợ lý AI |
| http://localhost:3000/orders | Danh sách đơn hàng (OMS), 120 đơn mẫu |
| http://localhost:3000/tracking | Tra cứu công khai, không cần đăng nhập |
| http://localhost:9080/api/health | Health qua gateway APISIX |
| http://localhost:9080/api/openapi.json | OpenAPI của core, không cần token |
| http://localhost:8081/admin/ | Keycloak Admin Console (chỉ mở trên 127.0.0.1) |

### 9. Xử lý sự cố thường gặp

- **WSL2 thiếu RAM:** Docker Desktop trên WSL2 mặc định có thể bị kẹp RAM ở mức thấp (đã gặp 3,66GB), khiến Keycloak và API khởi động rất chậm hoặc chết giữa chừng. Tạo file `%UserProfile%\.wslconfig` với nội dung `[wsl2]` và `memory=6GB`, rồi chạy `wsl --shutdown` và mở lại Docker Desktop.
- **Keycloak khởi động lâu:** khởi động lạnh khoảng 9 phút là bình thường; đừng restart container giữa chừng. Đợi `docker compose ps` báo keycloak healthy rồi đăng nhập lại.
- **Cổng bị chiếm:** lỗi thường là `port is already allocated`. Tìm tiến trình đang giữ cổng rồi dừng nó (Linux: `ss -ltnp | grep <cổng>`; Windows PowerShell: `netstat -ano | findstr :<cổng>`), rồi chạy lại `make up-build`.
- **`make down` và `make reset` khác nhau:** `make down` chỉ dừng service, giữ nguyên dữ liệu trong volume. `make reset` xóa toàn bộ volume (Postgres, SeaweedFS, ClamAV, Prometheus, Grafana) rồi seed lại từ đầu; chỉ chạy khi muốn làm sạch dữ liệu demo, và phải chắc chắn vì không khôi phục được.
- **ClamAV chưa sẵn sàng:** lần đầu tải chữ ký mất vài phút; nếu máy không chạy được ClamAV thì đặt `CLAMAV_ENABLED=false` trong `.env` rồi chạy lại `make up-build`.
- **Lỗi 401 khi gọi API:** token đã hết hạn; đăng xuất rồi đăng nhập lại.
- **Web trắng hoặc 500:** xem log bằng `make logs` (tương đương `docker compose logs -f --tail=100`), kiểm tra web và API đã healthy chưa rồi restart riêng web bằng `docker compose restart web`.
- **Seed trống hoặc sai:** chạy `make reset && make up-build` trước khi demo, không làm giữa demo.

### 10. Profile TLS/mTLS + OpenBao production-like

Overlay `compose.tls.yaml` bật HTTPS/mTLS nội bộ mà không đổi stack dev mặc định:

```bash
make tls-up       # sinh CA/cert dev + chạy overlay
SMOKE_SKIP_DIRECT=1 make smoke
make tls-smoke    # APISIX 9443, core/oms mTLS, OpenBao TLS + AppRole
make tls-reset    # xóa volume Raft/AppRole khi muốn init lại từ đầu
```

- APISIX thêm HTTPS `https://localhost:9443`; HTTP `:9080` vẫn giữ cho web local.
- `core-api`/`oms-api` chỉ nhận HTTPS + client cert; Caddy WAF và OMS→core
  (undici Agent) trình client cert.
- OpenBao chạy Raft + TLS + AppRole + audit file; unseal/root token nằm trong
  volume `bao-data` (chỉ dùng demo, production tách người giữ key).
- Cert nằm ở `infra/tls/certs/` (đã gitignore); cần `openssl` để sinh cert
  dev; production dùng cert-manager/CA thật, không dùng script dev.
- Web/Keycloak local vẫn HTTP; production đặt sau ingress TLS và cập nhật
  `KC_HOSTNAME`/issuer tương ứng.

### 11. Chạy phát triển và kiểm thử cục bộ

**Backend (`services/api`):**
```bash
cd services/api
npm install
npm run typecheck
npm run lint:deps
npm run build
npm test
# cùng image, chọn tầng bằng APP_MODE
APP_MODE=core PORT=3001 node dist/main.js
APP_MODE=oms PORT=3002 node dist/main.js
```

**Frontend (`apps/web`):**
```bash
cd apps/web
npm install
npm run typecheck
npm run lint
npm run build
```

**Hạ tầng & Giấy phép (tại gốc repo):**
```bash
docker compose config -q
make smoke   # health, gateway, OpenAPI, public tracking, protected 401
make lint    # yêu cầu đã cài reuse CLI
```

## Tài liệu

- [docs/olp-2026-mapping.md](docs/olp-2026-mapping.md) — Đối chiếu đề OLP 2026: yêu cầu → bằng chứng → khoảng trống
- [packages/contracts](packages/contracts/README.md) — Snapshot OpenAPI Tier 1/3 + JSON Schema contract
- [apps/workspace](apps/workspace/README.md) — App Tier 2 tách rời (tùy chọn, không chạy mặc định)
- [apps/oms](apps/oms/README.md) — App Tier 3 tách rời (tùy chọn, không chạy mặc định)
- [docs/backup-restore.md](docs/backup-restore.md) — Backup, restore drill và manifest Velero/pgBackRest
- [docs/olp-2026-principles.md](docs/olp-2026-principles.md) — Bằng chứng 4 nguyên lý DX-OS
- [docs/olp-2026-target-architecture.md](docs/olp-2026-target-architecture.md) — Kiến trúc đích 3 tầng DX-OS Open-Core
- [docs/olp-2026-workplan.md](docs/olp-2026-workplan.md) — Work package, phase, acceptance criteria
- [docs/demo-final-runbook.md](docs/demo-final-runbook.md) — Kịch bản demo 15 phút + fallback
- [docs/architecture.md](docs/architecture.md) — Kiến trúc hiện tại, danh sách mô-đun, migration và các màn đã nối API
- [docs/assistant-providers.md](docs/assistant-providers.md) — Cấu hình provider AI cho Trợ lý (Cloudflare, DeepSeek, OpenAI, self-host)
- [infra/README.md](infra/README.md) — Hướng dẫn chi tiết PostgreSQL, Keycloak và Apache APISIX
- [docs/adr/0001-workflow-engine.md](docs/adr/0001-workflow-engine.md) — Quyết định kiến trúc Workflow engine
- [docs/demo-m2-runbook.md](docs/demo-m2-runbook.md) — Kịch bản Mốc 2 (lịch sử, không dùng cho demo cuối)
- [CHANGELOG.md](CHANGELOG.md) — Lịch sử thay đổi phiên bản
- [CONTRIBUTING.md](CONTRIBUTING.md) — Hướng dẫn đóng góp và chuẩn PoF
- [SECURITY.md](SECURITY.md) — Chính sách báo cáo lỗ hổng bảo mật
- [LICENSES.md](LICENSES.md) — Bảng kê khai giấy phép thành phần
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) — Notice các thành phần third-party

---

## Đóng góp

Chúng tôi hoan nghênh mọi đóng góp tuân thủ quy trình truy vết Issue → Branch → Pull Request → Review và chuẩn PoF của dự án. Vui lòng đọc [CONTRIBUTING.md](CONTRIBUTING.md) trước khi bắt đầu.

---

## Giấy phép

Dự án được phát hành theo giấy phép **Apache License, Version 2.0**.

```text
Copyright 2026 BeyondDreams

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0
```

Xem toàn văn giấy phép tại [LICENSE](LICENSE) và thông tin bản quyền tại [NOTICE](NOTICE).

---

## Liên hệ

| Kênh | Liên kết |
|------|----------|
| **Bug Reports & Feature Requests** | [GitHub Issues](https://github.com/thienba33/OrderTower/issues) |
| **Security Advisories** | [SECURITY.md](SECURITY.md) |
| **Repository** | https://github.com/thienba33/OrderTower |

---

<p align="center">
  <strong>OrderTower</strong> — BeyondDreams · DX-OS Open-Core · OLP Tin học Sinh viên Việt Nam 2026
</p>
