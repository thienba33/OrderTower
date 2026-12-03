<!-- SPDX-License-Identifier: Apache-2.0 -->
# Bảng kê khai giấy phép

| Thành phần | Phiên bản | Giấy phép | Ghi chú |
| ---------- | --------- | --------- | ------- |
| Keycloak | 26.8.1 | Apache 2.0 | SSO và MFA |
| Apache APISIX | 3.19.0-debian | Apache 2.0 | API Gateway |
| PostgreSQL | 16 | PostgreSQL License | Cơ sở dữ liệu giao dịch |
| SeaweedFS | 4.51 | Apache 2.0 | Kho đối tượng, chế độ mini |
| ClamAV | stable | GPL-2.0 | Kiểm dịch file upload, chạy container độc lập qua giao thức TCP INSTREAM |
| OpenBao | 2.7.3 | MPL-2.0 | Quản lý secret dev (KV v2), thay Vault BUSL |
| Mosquitto | 2.0.20 | EPL-2.0 | MQTT broker, cảm biến và vị trí xe |
| PostgREST | v12.2.12 | MIT | API tự sinh từ PostgreSQL (core và OMS) |
| Next.js | 14.2.35 | MIT | Web điều hành |
| React | 18.3.1 | MIT | Giao diện web |
| lucide-react | 0.454.0 | ISC | Icon giao diện |
| NestJS | 12.4.2 | MIT | API dịch vụ |
| Tailwind CSS | 3.4.17 | MIT | Giao diện |
| @fontsource/be-vietnam-pro | 5.3.0 | OFL-1.1 | Font chữ tiếng Việt tự đóng gói |
| @aws-sdk/client-s3 | 3.1177.0 | Apache-2.0 | Truy cập kho đối tượng SeaweedFS qua S3 (API) |
| jose | 6.2.17 | MIT | Xác thực JWT Keycloak (API) |
| pg | 8.23.1 | MIT | Truy cập Postgres (API) |
| reflect-metadata | 0.2.2 | Apache-2.0 | Decorator NestJS (API) |
| rxjs | 7.8.2 | Apache-2.0 | Luồng bất đồng bộ NestJS (API) |
| parquetjs-lite | 0.8.7 | MIT | Ghi/đọc Parquet cho lakehouse-lite (API) |
| server-only | 0.0.1 | MIT | Đánh dấu module chỉ chạy server (web) |

### Hạ tầng, bảo mật và observability

| Thành phần | Phiên bản | Giấy phép | Ghi chú |
| ---------- | --------- | --------- | ------- |
| Caddy | 2.11.4 | Apache-2.0 | Reverse proxy WAF, chạy service riêng |
| Coraza / OWASP CRS | theo image WAF | Apache-2.0 | WAF engine + rule set, chạy trong Caddy |
| Prometheus | v3.1.0 | Apache-2.0 | Thu thập metrics |
| Grafana | 11.4.0 | AGPL-3.0 | Dashboard, chạy service riêng; không link vào code |
| Node.js | 22 | MIT | Runtime API/web |
| PostgreSQL | 16 | PostgreSQL License | Database |
| Keycloak | 26.8.1 | Apache-2.0 | Identity/SSO |
| Apache APISIX | 3.19.0-debian | Apache-2.0 | API Gateway |
| SeaweedFS | 4.51 | Apache-2.0 | Object storage |
| ClamAV | stable | GPL-2.0 | Antivirus, chạy service riêng |
| OpenBao | 2.7.3 | MPL-2.0 | Secret management |
| Mosquitto | 2.0.20 | EPL-2.0 | MQTT broker |
| PostgREST | v12.2.12 | MIT | API tự sinh từ PostgreSQL |

### Công cụ phát triển / SBOM

| Thành phần | Phiên bản | Giấy phép | Ghi chú |
| ---------- | --------- | --------- | ------- |
| TypeScript | 5.9.3 / 5.6.3 | Apache-2.0 | Build API/web |
| Jest | 30.5.2 | MIT | Unit/integration test |
| ts-jest | 29.4.15 | MIT | Jest transformer |
| pg-mem | 3.0.14 | MIT | Postgres in-memory cho test |
| @cyclonedx/cyclonedx-npm | theo lockfile | Apache-2.0 | Sinh SBOM CycloneDX |
| REUSE | 6.3.0 | GPL-3.0-or-later | Kiểm tra license header (dev tool) |

SBOM (CycloneDX 1.7) sinh từ lockfile bằng @cyclonedx/cyclonedx-npm:
`sbom/api.cyclonedx.json` (services/api, 572 thành phần) và
`sbom/web.cyclonedx.json` (apps/web, 362 thành phần). Mỗi tệp gồm cả
dependencies dùng khi chạy và dependencies chỉ dùng khi phát triển.

> Các thành phần GPL/AGPL/MPL ở trên chạy như service/tool riêng, không
> được link tĩnh vào mã Apache-2.0 của OrderTower. Bản toàn văn giấy phép
> third-party có trong thư mục `THIRD_PARTY_LICENSES/` (MIT,
> BSD-2-Clause, BSD-3-Clause, ISC, OFL-1.1, MPL-2.0, GPL-2.0, AGPL-3.0,
> PostgreSQL License, EPL-2.0); `LICENSES/Apache-2.0.txt` là bản toàn văn
> của giấy phép dự án.
