<!-- SPDX-License-Identifier: Apache-2.0 -->
# Third-party notices

OrderTower phân phối mã nguồn của mình theo Apache-2.0. Các thành phần dưới
đây được dùng như dependency, container image hoặc công cụ phát triển; mỗi
thành phần giữ giấy phép gốc của nó.

> Đây là bảng notice. Bản toàn văn của từng giấy phép được đối chiếu từ
> nguồn upstream tương ứng; `LICENSES/Apache-2.0.txt` là bản toàn văn của
> giấy phép dự án. Bản toàn văn của từng giấy phép có trong thư mục
> `THIRD_PARTY_LICENSES/` (MIT, BSD-2-Clause, BSD-3-Clause, ISC, OFL-1.1,
> MPL-2.0, GPL-2.0-only, AGPL-3.0, PostgreSQL License, EPL-2.0,
> BlueOak-1.0.0, CC-BY-4.0, CC0-1.0, Python-2.0, 0BSD).

## Runtime services

| Thành phần | Giấy phép | Upstream |
|---|---|---|
| Keycloak 26.8.1 | Apache-2.0 | https://github.com/keycloak/keycloak |
| Apache APISIX 3.19.0 | Apache-2.0 | https://github.com/apache/apisix |
| PostgreSQL 16 | PostgreSQL License | https://www.postgresql.org/about/licence/ |
| PostGIS 3.x (postgresql-16-postgis-3, Debian bookworm) | GPL-2.0 | https://postgis.net/ |
| SeaweedFS 4.51 | Apache-2.0 | https://github.com/seaweedfs/seaweedfs |
| ClamAV 1.5.5 | GPL-2.0-only | https://github.com/Cisco-Talos/clamav |
| OpenBao 2.7.3 | MPL-2.0 | https://github.com/openbao/openbao |
| Mosquitto 2.0.20 | EPL-2.0 | https://github.com/eclipse-mosquitto/mosquitto |
| PostgREST v12.2.12 | MIT | https://github.com/PostgREST/postgrest |
| DuckDB CLI v1.1.3 | MIT | https://github.com/duckdb/duckdb |
| Poppler (poppler-utils, theo Debian bookworm) | GPL-2.0-or-later | https://poppler.freedesktop.org/ |
| Tesseract (tesseract-ocr, theo Debian bookworm) | Apache-2.0 | https://github.com/tesseract-ocr/tesseract |
| Caddy 2.11.4 | Apache-2.0 | https://github.com/caddyserver/caddy |
| Coraza / OWASP CRS | Apache-2.0 | https://github.com/corazawaf/coraza · https://github.com/coreruleset/coreruleset |
| Prometheus v3.1.0 | Apache-2.0 | https://github.com/prometheus/prometheus |
| Grafana 11.4.0 | AGPL-3.0 | https://github.com/grafana/grafana |

## Application dependencies

| Thành phần | Giấy phép | Upstream |
|---|---|---|
| NestJS 12.4.2 | MIT | https://github.com/nestjs/nest |
| bpmn-engine 26.0.6 | MIT | https://github.com/paed01/bpmn-engine |
| Next.js 14.2.35 | MIT | https://github.com/vercel/next.js |
| React 18.3.1 | MIT | https://github.com/facebook/react |
| Tailwind CSS 3.4.17 | MIT | https://github.com/tailwindlabs/tailwindcss |
| lucide-react 0.454.0 | ISC | https://github.com/lucide-icons/lucide |
| jose 6.2.17 | MIT | https://github.com/panva/jose |
| pg 8.23.1 | MIT | https://github.com/brianc/node-postgres |
| @aws-sdk/client-s3 3.1177.0 | Apache-2.0 | https://github.com/aws/aws-sdk-js-v3 |
| parquetjs-lite 0.8.7 | MIT | https://github.com/LibertyDSNP/parquetjs |
| @fontsource/be-vietnam-pro 5.3.0 | OFL-1.1 | https://github.com/google/fonts/tree/main/ofl/bevietnampro |
| server-only 0.0.1 | MIT | https://github.com/vercel/server-only |

## Dev tools / build

| Thành phần | Giấy phép | Upstream |
|---|---|---|
| TypeScript | Apache-2.0 | https://github.com/microsoft/TypeScript |
| Jest | MIT | https://github.com/jestjs/jest |
| ts-jest | MIT | https://github.com/kulshekhar/ts-jest |
| pg-mem | MIT | https://github.com/oguimbal/pg-mem |
| caniuse-lite 1.0.30001820 (web) / 1.0.30001823 (api) | CC-BY-4.0 | https://github.com/browserslist/caniuse-lite |
| axe-core 4.14.0 | MPL-2.0 | https://github.com/dequelabs/axe-core |
| argparse 2.0.1 (web) | Python-2.0 | https://github.com/nodeca/argparse |
| @cyclonedx/cyclonedx-npm | Apache-2.0 | https://github.com/CycloneDX/cyclonedx-node-npm |
| REUSE | GPL-3.0-or-later | https://github.com/fsfe/reuse-tool |

## GitOps / vận hành (k8s, không nằm trong stack compose mặc định)

| Thành phần | Giấy phép | Upstream |
|---|---|---|
| pgBackRest 2.54.2 | MIT | https://github.com/pgbackrest/pgbackrest |

## Ghi chú license

- **GPL-2.0-only (ClamAV)** và **AGPL-3.0 (Grafana)** là giấy phép OSI-approved
  nhưng copyleft. Các thành phần này chạy như service riêng, giao tiếp qua
  TCP/HTTP, không được link vào mã Apache-2.0 của OrderTower. ClamAV ghi
  "GPL-2.0-only" vì header nguồn của nó chỉ ghi "GNU General Public License
  version 2", không có điều khoản "or any later version".
- Không dùng **Vault (BUSL)**, **Redpanda (BSL)** hoặc **Redis 7.4+ (RSAL/SSPL)**
  trong sản phẩm phát hành; dùng OpenBao, NATS/Kafka, Valkey.
- Nếu thêm dependency/image mới, cập nhật bảng này và SBOM trước khi merge.
