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

Các doanh nghiệp nhỏ và hộ kinh doanh bán hàng đa kênh (1 kho, 1 đội xe nhỏ) thường xử lý đơn bằng file rời, tin nhắn riêng và giấy tờ thủ công, dẫn đến:

1. **Đơn trùng lặp và sai địa chỉ**: thiếu kiểm tra trùng mã và độ tin cậy địa chỉ khi nhận đơn từ Chat, Web, Điện thoại.
2. **Tồn kho cập nhật chậm**: khó biết tồn khả dụng thực tế sau khi giữ hàng cho đơn đang xử lý.
3. **Quy trình thiếu thống nhất, khó truy vết**: không có nhật ký thay đổi bất biến hay phê duyệt khi sửa đơn nhạy cảm.
4. **Điều phối thủ công, thiếu minh bạch**: khách và quản lý khó theo dõi trạng thái giao nhận, tỷ lệ hoàn hay cảnh báo thiếu hàng sớm.

### Đối tượng người dùng

| Vai trò | Nhu cầu vận hành |
|---------|-------------------|
| **Điều phối viên** | Nhận đơn, chia việc telesale/kho, điều xe, xử lý hoàn tiền |
| **Nhân viên kho** | Tồn khả dụng theo SKU, đóng gói đơn được phân công |
| **Nhân viên CSKH** | Xác minh địa chỉ, ghi cuộc gọi, ticket và đề xuất hoàn/hạn chế |
| **Tài xế** | Chỉ xem chuyến của mình, giao/báo thất bại kèm ảnh bằng chứng |
| **Quản lý** | Duyệt điểm nhạy cảm, theo dõi DX-Score |
| **Quản trị viên** | Giám sát audit log, định nghĩa workflow, phân quyền |
| **Khách hàng mô phỏng** | Tra cứu đơn công khai bằng mã đơn và SĐT |

---

## Giải pháp kỹ thuật

### Tổng quan giải pháp

**OrderTower** được thiết kế cho cuộc thi **Olympic Tin học Sinh viên Việt Nam 2026, Khối Phần mềm nguồn mở** (chủ đề **DX-OS Open-Core**), định vị theo **3 tầng** của đề:

- **Tầng 1 - DX-OS Open-Core (Platform Layer):** Lõi chạy ngầm, không UI: định danh/SSO/RBAC (Keycloak), API Gateway (APISIX + WAF), PostgreSQL 16, Workflow engine đọc JSON có phiên bản, Audit log nối chuỗi SHA-256, Phê duyệt dùng chung, dữ liệu phi cấu trúc (SeaweedFS S3 + ClamAV). Tầng 1 không tách rời nghiệp vụ logistics: RBAC lõi chỉ nhận 7 vai logistics; lõi gọi ngược OMS qua `/internal/orders`; lõi đẩy BPMN và version active sang OMS qua `/internal/workflow`.
- **Tầng 2 - DX-OS Workspace:** Không gian làm việc trong cùng web app `:3000`, điểm vào `/workspace`. Sidebar gom theo chức năng, không chia nhóm H/P/D/I: 5 mục gồm Tổng quan và 4 trang Việc của tôi, Phê duyệt, Phân tích, Trợ lý AI, dùng API thật của Tầng 1.
- **Tầng 3 - OrderTower OMS:** Ứng dụng nghiệp vụ đơn hàng/logistics: đơn 9 trạng thái, tồn kho, giao nhận, hoàn hàng, CSKH. Đây là ứng dụng Tier 3 tiêu thụ dịch vụ lõi, không phải nền tảng.

Đối chiếu đề thi, kế hoạch và kiến trúc đích 3 tầng: xem [docs/olp-2026-mapping.md](docs/olp-2026-mapping.md), [docs/olp-2026-workplan.md](docs/olp-2026-workplan.md) và [docs/olp-2026-target-architecture.md](docs/olp-2026-target-architecture.md). Chi tiết tách schema core/oms và từng deployable: xem [docs/architecture.md](docs/architecture.md).

### Điểm nổi bật của giải pháp

| Đặc điểm | Mô tả |
|----------|-------|
| **Workspace (Tier 2)** | Web app `:3000`, sidebar 20 mục, 2 mục lớn Nghiệp vụ (Tier 3) và Không gian làm việc (Tier 2, 5 mục: Tổng quan + Việc của tôi, Phê duyệt, Phân tích, Trợ lý AI) |
| **Tách Tier 1 / Tier 3** | `core-api` chỉ nạp CoreModule, `oms-api` chỉ nghiệp vụ, `insight-api` cho BI/catalog/archive/assistant/telemetry; cùng image chạy `APP_MODE=all\|core\|oms\|insight`; WAF route theo path; schema `core`/`oms` + role DB DML-only cho OMS |
| **Workflow theo tệp + BPMN** | Engine riêng đọc `order-flow.v3.json` (9 trạng thái, 10 chuyển); BPMN 2.0 export/import, runtime `bpmn-engine`, đồng bộ definition/active sang OMS |
| **Bảo mật + audit** | PKCE S256 qua Keycloak, MFA TOTP cho admin/manager, service account `client_credentials`, `@Roles` ở API, tenant/RLS; audit SHA-256 + trigger WORM, `/api/audit/verify`; OpenBao KV v2 cho dev, profile TLS có Raft + AppRole |
| **Dữ liệu + file + hợp đồng API** | PostgREST `:3004`/`:3005` read-only (role chỉ SELECT, không PII); SeaweedFS S3 + ClamAV quét `INSTREAM`, signed URL ngắn hạn; snapshot OpenAPI + JSON Schema trong `packages/contracts`; checkpoint audit ra S3 kèm SHA-256 |
| **Observability + automation** | JSON access log, `/api/metrics`, Prometheus + Grafana; scheduler 15s/60s/24h: outbox relay, SLA scan, lakehouse archive |
| **Trợ lý AI + telemetry** | Agent hội thoại có citation, redaction PII, draft nhập kho + confirmation gate, fallback luật; HTTP ingest + MQTT, twin/NGSI-LD, PostGIS, bản đồ đội xe |
| **PoF + kiểm thử** | Apache 2.0, REUSE/SPDX trong CI, SBOM CycloneDX 1.7 (API 572, web 362); **102 suite / 1108 test API**; CI chạy reuse, API, web, docker build và compose |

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

> `core-api` chỉ nạp module lõi, `oms-api` nạp nghiệp vụ OMS; hai API dùng hai database vật lý riêng (`ordertower_core` và `ordertower_oms`). OMS dùng role chỉ DML, không chạy migration/RLS; `db-migrate` áp DDL/RLS một lần cho từng DB. Audit, notifications, approvals, storage và workflow instance của OMS đi qua CoreClient, không đọc/ghi trực tiếp bảng core; bù trừ order/workflow nằm trong `oms.workflow_compensations` và retry qua restart.

- **Workflow engine:** mô-đun riêng trong `services/api/src/workflow/`, đọc JSON có phiên bản để kiểm soát chuyển trạng thái và ghi lịch sử/người duyệt; đã có BPMN 2.0 export/import, designer view và runtime `bpmn-engine` song song; order-flow vẫn chạy state machine JSON.
- **Phạm vi hiện tại:** lớp BI chạy mức pilot bằng quy tắc xác định; chuẩn hóa địa chỉ dùng bảng địa danh; assistant dùng tool-calling + fallback luật, cấu hình được Cloudflare/OpenAI-compatible/Ollama. UI Tier 2 ở `apps/web/app/workspace/*`; `apps/driver` và `packages/shared` vẫn là khung, tách riêng ở Phase 4.

Xem phân tích chi tiết các mô-đun, migration và giới hạn đã biết tại [docs/architecture.md](docs/architecture.md).

---

## Tính năng chính

### Không gian làm việc (Tier 2)

- **Tổng quan:** `/workspace` là trang tổng quan của không gian.
- **Việc của tôi:** `/workspace/my-work` hợp nhất việc được giao, phê duyệt, ticket, thông báo và tài liệu.
- **Phê duyệt:** `/workspace/approvals` duyệt/từ chối các yêu cầu, người xin không tự duyệt.
- **Phân tích:** `/workspace/analytics` (BI/DX-Score, dự báo, phát hiện bất thường, đề xuất hành động, phả hệ dữ liệu).
- **Trợ lý AI:** `/workspace/assistant` hoặc widget nổi, có citation, guardrail và fallback luật.

### Luồng đơn hàng và kho

- Vòng đời đơn **9 trạng thái**: `Mới tạo` -> `Đã kiểm tra` -> `Chờ kho` -> `Đang đóng gói` -> `Chờ điều xe` -> `Đang giao` -> `Đã giao` -> `Hoàn` / `Hủy`.
- Tồn kho **40 SKU**, hiển thị tồn khả dụng (tổng tồn trừ lượng đang giữ chỗ cho đơn), chặn chuyển kho khi thiếu hàng.
- Kiểm tra độ tin cậy địa chỉ (ngưỡng tối thiểu 70/100) và quản lý hàng đợi phê duyệt cho các thao tác nhạy cảm.
- Rào chắn backend: trùng mã, tồn kho, độ tin cậy địa chỉ, hướng đóng đơn, phê duyệt sửa đơn đã đóng.

### Giao nhận, CSKH và tra cứu công khai

- Quản lý **Xe**, **Tài xế** và **Shipment** (5 trạng thái); tài xế chỉ xem và thao tác trên đơn/chuyến của chính mình; tải ảnh bằng chứng giao hàng (`proofPhotoFileId`).
- Quản lý **Hoàn hàng**, **Phân công telesale/kho**, **Nhật ký cuộc gọi**, **Cờ hạn chế** và **Ticket CSKH** (kèm 4 KPI thời gian thực).
- Trang **Theo dõi đơn hàng** công khai (`/tracking` qua `GET /api/public/tracking`): tra cứu bằng mã đơn và SĐT, không lộ dữ liệu nội bộ.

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

- **Giấy phép:** Apache License 2.0 toàn văn tại [LICENSE](LICENSE), bản quyền tại [NOTICE](NOTICE), khai báo SPDX trong tệp mã và kiểm tra bằng `reuse lint` trong CI. Đề gọi **PoF = Point of Failure** (50 điểm), không phải "Proof of Freedom".
- **SBOM & Phụ thuộc:** Bảng kê khai giấy phép tại [LICENSES.md](LICENSES.md) cùng 2 tệp SBOM CycloneDX 1.7 sinh từ lockfile bằng `@cyclonedx/cyclonedx-npm`: [sbom/api.cyclonedx.json](sbom/api.cyclonedx.json) (572 thành phần) và [sbom/web.cyclonedx.json](sbom/web.cyclonedx.json) (362 thành phần).
- **Phát hành mở:** Theo SemVer, định dạng `.tar.gz` kèm checksum `SHA256SUMS` qua [scripts/make-release.sh](scripts/make-release.sh).
- **Third-party:** Notice giấy phép tại [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md); GPL/AGPL/MPL chạy service/tool riêng, không link vào mã Apache-2.0.
- **Đối chiếu đề:** [docs/olp-2026-mapping.md](docs/olp-2026-mapping.md), [docs/olp-2026-workplan.md](docs/olp-2026-workplan.md), [docs/demo-final-runbook.md](docs/demo-final-runbook.md).

---

## Cấu trúc dự án

```text
OrderTower/
├── apps/web/            # Next.js 14: Tier 2 (/workspace) + Tier 3 OMS + tài xế (/driver)
├── apps/driver/         # Khung app tài xế riêng (chưa tách)
├── apps/workspace/      # App Tier 2 tách rời (tùy chọn, không chạy mặc định)
├── apps/oms/            # App Tier 3 tách rời (tùy chọn, không chạy mặc định)
├── services/api/        # NestJS: core-api + oms-api + insight-api (chọn bằng APP_MODE); src/core, src/oms, src/bi, src/assistant, src/automation, src/db (60 migration SQL)
├── packages/shared/     # Khung kiểu dùng chung (chưa tách)
├── packages/contracts/  # Snapshot OpenAPI + JSON Schema
├── infra/               # Keycloak realm, APISIX standalone, Postgres init, GitOps, TLS
├── sbom/                # SBOM CycloneDX cho API và Web
├── seeds/               # Dữ liệu mẫu minh họa cũ (API tự seed từ src/**/data/)
├── docs/                # architecture, ADR, OLP mapping/workplan, demo runbook
├── scripts/             # generate-sample-data, make-release, smoke-test, backup/restore
├── compose.yaml         # 14 dịch vụ mặc định + profile secrets, observability, TLS
├── Makefile             # up/up-build/down/reset/build/smoke/lint/release
├── CHANGELOG.md         # Lịch sử phiên bản
├── CONTRIBUTING.md      # Hướng dẫn đóng góp và chuẩn PoF
└── LICENSES.md          # Bảng kê khai giấy phép thành phần
```

---

## Công nghệ sử dụng

### Backend & Platform (Tầng 1 & API)

| Thành phần | Công nghệ | Phiên bản |
|------------|-----------|-----------|
| **API Framework** | NestJS + TypeScript | 12 / 5 |
| **BPMN XML** | `fast-xml-parser` | 5 |
| **BPMN runtime** | `bpmn-engine` | 26 |
| **Database** | PostgreSQL (`pg`) | 16 |
| **Identity / SSO** | Keycloak + `jose` (JWKS) | 26.8.1 |
| **API Gateway** | Apache APISIX (standalone) | 3.19.0-debian |
| **Object Storage** | SeaweedFS + AWS SDK S3 | 4.51 |
| **Antivirus Scan** | ClamAV (`INSTREAM` TCP :3310) | `1.5.5` |
| **Testing** | Jest + `pg-mem` | 30 |

### Frontend Web (Tầng 2 Workspace + Tầng 3 OMS)

| Thành phần | Công nghệ | Phiên bản |
|------------|-----------|-----------|
| **Framework** | Next.js (App Router) | 14 |
| **UI Library** | React + Lucide Icons | 18 |
| **Styling** | Tailwind CSS | 3 |
| **Language** | TypeScript | 5 |

---

## Cài đặt và chạy thử

OrderTower chạy trọn bộ bằng Docker Compose: 14 dịch vụ mặc định, không cần cài thêm gì ngoài Docker, Git và (chỉ khi chạy riêng từng app) Node.js.

### Yêu cầu hệ thống

- **Docker** và **Docker Compose v2** (Docker Desktop 4.x trở lên trên Windows/macOS, Docker Engine kèm plugin Compose v2 trên Linux)
- **Make** (chỉ để chạy lệnh tắt trong Makefile): có sẵn trên Linux/macOS. Trên Windows PowerShell chưa có, cài bằng `choco install make` hoặc `winget install GnuWin32.Make`, hoặc chạy trong WSL/Git Bash. Không có make vẫn chạy được bằng lệnh `docker compose` tương đương (xem bước 3-4). Lưu ý `make smoke` gọi script bash nên phải chạy trong WSL hoặc Git Bash, không chạy được trong PowerShell.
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

Mở `.env` và điền trước khi khởi động. File `.env` đã nằm trong `.gitignore`, không commit file này.

Bắt buộc phải điền (đang để trống trong `.env.example`, stack không chạy được nếu thiếu):

- `POSTGRES_ADMIN_PASSWORD`, `ORDERTOWER_DB_PASSWORD`, `KEYCLOAK_DB_PASSWORD`
- `KEYCLOAK_ADMIN_USERNAME`, `KEYCLOAK_ADMIN_PASSWORD`
- `ORDERTOWER_DEMO_PASSWORD` (mật khẩu chung cho 18 tài khoản demo)

Có sẵn giá trị mẫu nhưng phải thay trước khi chạy:

- `INTERNAL_API_TOKEN` (chuỗi ngẫu nhiên dài; core-api và oms-api dùng cùng giá trị)
- `ORDERTOWER_SERVICE_CLIENT_SECRET`
- `ORDERTOWER_READ_DB_PASSWORD`
- Mật khẩu trong `DATABASE_URL`, `OMS_DATABASE_URL`, `OMS_MIGRATIONS_DATABASE_URL` phải khớp `ORDERTOWER_DB_PASSWORD` (ghi dạng URL-encoded)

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
- `core-api`/`oms-api` chỉ nhận HTTPS + client cert; Caddy WAF và OMS->core trình client cert.
- OpenBao chạy Raft + TLS + AppRole + audit file; unseal/root token nằm trong volume `bao-data` (chỉ dùng demo).
- Cert nằm ở `infra/tls/certs/` (đã gitignore); cần `openssl` để sinh cert dev; production dùng cert-manager/CA thật.

### 11. Chạy phát triển và kiểm thử cục bộ

**Backend (`services/api`):**
```bash
cd services/api
npm install
npm run typecheck && npm run lint:deps && npm run build
npm test
APP_MODE=core PORT=3001 node dist/main.js # oms: APP_MODE=oms PORT=3002
```

**Frontend (`apps/web`):**
```bash
cd apps/web
npm install
npm run typecheck && npm run lint
npm run build
```

**Hạ tầng và giấy phép (tại gốc repo):**
```bash
docker compose config -q
make smoke
make lint    # yêu cầu đã cài reuse CLI
```

## Tài liệu

**Đối chiếu đề và kiến trúc:**
- [docs/olp-2026-mapping.md](docs/olp-2026-mapping.md) - Đối chiếu đề OLP 2026: yêu cầu, bằng chứng, khoảng trống
- [docs/olp-2026-principles.md](docs/olp-2026-principles.md) - Bằng chứng 4 nguyên lý DX-OS
- [docs/olp-2026-target-architecture.md](docs/olp-2026-target-architecture.md) - Kiến trúc đích 3 tầng DX-OS Open-Core
- [docs/olp-2026-workplan.md](docs/olp-2026-workplan.md) - Work package, phase, acceptance criteria
- [docs/architecture.md](docs/architecture.md) - Kiến trúc hiện tại, danh sách mô-đun, migration và các màn đã nối API
- [docs/adr/0001-workflow-engine.md](docs/adr/0001-workflow-engine.md) - Quyết định kiến trúc Workflow engine
- [docs/demo-final-runbook.md](docs/demo-final-runbook.md) - Kịch bản demo 15 phút + fallback
- [docs/demo-m2-runbook.md](docs/demo-m2-runbook.md) - Kịch bản Mốc 2 (lịch sử, không dùng cho demo cuối)

**Vận hành và tham chiếu:**
- [packages/contracts](packages/contracts/README.md) - Snapshot OpenAPI Tier 1/3 + JSON Schema contract
- [apps/workspace](apps/workspace/README.md) - App Tier 2 tách rời (tùy chọn, không chạy mặc định)
- [apps/oms](apps/oms/README.md) - App Tier 3 tách rời (tùy chọn, không chạy mặc định)
- [docs/backup-restore.md](docs/backup-restore.md) - Backup, restore drill và manifest Velero/pgBackRest
- [docs/assistant-providers.md](docs/assistant-providers.md) - Cấu hình provider AI cho Trợ lý (Cloudflare, DeepSeek, OpenAI, self-host)
- [infra/README.md](infra/README.md) - Hướng dẫn chi tiết PostgreSQL, Keycloak và Apache APISIX
- [CHANGELOG.md](CHANGELOG.md) - Lịch sử thay đổi phiên bản
- [CONTRIBUTING.md](CONTRIBUTING.md) - Hướng dẫn đóng góp và chuẩn PoF
- [SECURITY.md](SECURITY.md) - Chính sách báo cáo lỗ hổng bảo mật
- [LICENSES.md](LICENSES.md) - Bảng kê khai giấy phép thành phần
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) - Notice các thành phần third-party

---

## Đóng góp

Chúng tôi hoan nghênh mọi đóng góp tuân thủ quy trình truy vết Issue -> Branch -> Pull Request -> Review và chuẩn PoF của dự án. Vui lòng đọc [CONTRIBUTING.md](CONTRIBUTING.md) trước khi bắt đầu.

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
  <strong>OrderTower</strong> - BeyondDreams, DX-OS Open-Core, OLP Tin học Sinh viên Việt Nam 2026
</p>
