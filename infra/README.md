<!-- SPDX-License-Identifier: Apache-2.0 -->
# Hạ tầng local

Hướng dẫn chạy PostgreSQL, Keycloak và APISIX cho môi trường phát triển OrderTower.
Chạy các lệnh bên dưới tại **thư mục gốc dự án**.

## 1. Điền cấu hình

Nếu chưa có `.env`, sao chép `.env.example` thành `.env`:

```bash
cp .env.example .env
```

Điền các biến sau trong `.env`:

| Biến | Dùng để làm gì? |
| --- | --- |
| `POSTGRES_ADMIN_PASSWORD` | Mật khẩu user quản trị PostgreSQL `ordertower` |
| `ORDERTOWER_DB_PASSWORD` | Mật khẩu user backend `ordertower_app`, khác mật khẩu quản trị |
| `DATABASE_URL` | Kết nối bằng `ordertower_app`; điền mật khẩu ứng dụng đã URL-encode |
| `KEYCLOAK_DB_PASSWORD` | Keycloak kết nối PostgreSQL |
| `KEYCLOAK_ADMIN_USERNAME` | Tên đăng nhập quản trị Keycloak |
| `KEYCLOAK_ADMIN_PASSWORD` | Mật khẩu quản trị Keycloak |
| `ORDERTOWER_DEMO_PASSWORD` | Mật khẩu chung cho bảy tài khoản demo |
| `ORDERTOWER_SERVICE_CLIENT_SECRET` | Secret client `ordertower-service` |
| `ORDERTOWER_READ_DB_PASSWORD` | Mật khẩu role chỉ đọc cho PostgREST |

Không commit `.env`. Bộ tài khoản demo chỉ dùng cho môi trường local.

`DATABASE_URL` trong mẫu dùng hostname `postgres` cho backend chạy trong
Docker. Nếu chạy backend trên máy host, đổi hostname thành `localhost`.
Compose chỉ truyền các biến ứng dụng cần cho API, không truyền mật khẩu
quản trị PostgreSQL/Keycloak; frontend hiện không cần nhận file `.env`.

## 2. Khởi động

```bash
docker compose up -d postgres keycloak apisix
docker compose ps -a
docker compose logs -f keycloak
```

Lần đầu cần chờ Keycloak tạo bảng và import realm `ordertower`.
Nhấn `Ctrl+C` để thoát phần xem log; container vẫn chạy.

## 3. Đăng nhập và kiểm tra

| Trang | Địa chỉ | Tài khoản |
| --- | --- | --- |
| Quản trị Keycloak | http://localhost:8081/admin/ | Dùng `KEYCLOAK_ADMIN_USERNAME` và `KEYCLOAK_ADMIN_PASSWORD`; chọn realm `ordertower` |
| Hồ sơ cá nhân qua APISIX | http://localhost:9080/realms/ordertower/account/ | Dùng tài khoản demo và `ORDERTOWER_DEMO_PASSWORD` |

Người dùng truy cập Keycloak qua APISIX ở cổng `9080`. Cổng `8081` chỉ
mở trên máy chạy Docker (`127.0.0.1`) để quản trị; `/admin/*` không được
chuyển tiếp qua Gateway. Người có quyền truy cập máy local vẫn có thể
gọi trực tiếp cổng này. Không công khai cổng `8081` khi triển khai.
Các tài khoản được tạo và gán role khi import lần đầu:

| Tài khoản | Role của OrderTower |
| --- | --- |
| `demo.admin` | `admin` |
| `demo.dispatcher` | `dispatcher` |
| `demo.warehouse-staff` | `warehouse-staff` |
| `demo.customer-service` | `customer-service` |
| `demo.driver` | `driver` |
| `demo.manager` | `manager` |
| `demo.customer` | `customer` |

`demo.admin` là Admin ứng dụng, không có quyền quản trị Keycloak.
Mỗi tài khoản có thêm quyền `account/view-profile` và `account/manage-account`
để sử dụng trang hồ sơ cá nhân.

`demo.admin` và `demo.manager` bắt buộc MFA TOTP; các vai khác login một bước.
Secret demo, flow và recovery code ở [`keycloak/README.md`](keycloak/README.md).

### Service account

Client confidential `ordertower-service` dùng `client_credentials`, secret
tạo client nhưng không tự gán client role; chạy một lần:

```bash
make keycloak-service-role
```

Script gán role `dispatcher` cho `service-account-ordertower-service` bằng
`kcadm.sh` (idempotent), cấp realm-management và bật standard token exchange.
Keycloak bật feature `token-exchange`; exchange V2 service→`ordertower-web`
đã kiểm chứng.

## 4. Khi thay đổi cấu hình

- **Realm JSON:** chỉ tự import khi realm chưa tồn tại. Nếu đã chạy rồi,
  cập nhật qua Admin Console hoặc Admin API; restart không áp dụng lại JSON.
- **Mật khẩu demo:** đổi biến trong `.env` không tự đổi mật khẩu người dùng
  đã tồn tại. Đổi mật khẩu qua Keycloak.
- **Database:** script khởi tạo chỉ tự chạy khi volume PostgreSQL trống.
  Nếu volume đã tồn tại mà thiếu database `keycloak`, cần tạo bổ sung.

JSON hiện bật đăng ký và quên mật khẩu. Với realm đã tồn tại, bật tại
**Realm settings → Login → User registration / Forgot password**.
Quên mật khẩu cần cấu hình SMTP tại **Realm settings → Email** và email
nhận thư được; địa chỉ demo `@example.test` không nhận thư.
Người tự đăng ký không tự được gán role nghiệp vụ.

Để dừng dịch vụ và giữ dữ liệu:

```bash
docker compose down
```

`make down` giữ volume; chỉ dùng `make reset` hoặc
`docker compose down -v` khi muốn xóa dữ liệu và seed lại từ đầu.

## Các file cấu hình

### PostgreSQL và tài khoản ứng dụng

PostgreSQL chỉ mở `127.0.0.1:5432` trên máy host. User `ordertower` giữ
vai trò quản trị; backend dùng `ordertower_app`, không có quyền superuser,
tạo database, tạo role hoặc vượt RLS. User ứng dụng được kết nối, tạo bảng
trong schema `core` của database `ordertower_core` và schema `oms` của
database `ordertower_oms` để chạy migration, nhưng không được kết nối
database `keycloak`. Keycloak giữ user riêng `keycloak`. Mỗi database chỉ
còn `schema_migrations` ở `public`; `core-api` dùng
`DB_SEARCH_PATH=core,public`, `oms-api` dùng `oms,public`.

`oms-api` dùng role `ordertower_oms` chỉ có `SELECT/INSERT/UPDATE/DELETE`
trên schema `oms`, không có DDL, không CONNECT vào `ordertower_core`, và chạy
với `DB_RUN_MIGRATIONS=false`. `db-migrate` dùng role `ordertower_app` chạy
migration/RLS một lần cho từng DB trước khi API khởi động. Đặt
`ORDERTOWER_OMS_DB_PASSWORD`, `OMS_DATABASE_URL` và
`OMS_MIGRATIONS_DATABASE_URL` trong `.env` để dùng role riêng. Với volume đã
có dữ liệu, chạy `make db-roles` và `make db-split` để tạo/cập nhật role,
database và grant.

PostgREST dùng role `ordertower_read` chỉ SELECT trên schema `api` (view tổng
hợp không PII) và không có quyền trên schema `core`/`oms`; đặt
(`:3004`) và `postgrest-oms` (`:3005`) chỉ mở loopback để demo/kiểm thử.

Audit của OMS ghi vào `oms.audit_outbox`; publisher gọi core-api
`POST /api/audit/ingest` bằng `INTERNAL_API_TOKEN` (đặt trong `.env`, cùng
giá trị cho core/OMS) và `CORE_API_URL` (mặc định `http://core-api:3001/api`
trong compose). Notifications của OMS dùng `NOTIFICATIONS_MODE=http` và đi
qua `/api/notifications/internal/*`; approvals dùng `APPROVALS_MODE=http` và
`/api/approvals/internal/*`; storage dùng `STORAGE_MODE=http` và
`/api/files/internal/*`; workflow instance dùng `WORKFLOW_MODE=http` và
`/api/workflow/internal/instances/*`; OMS không đọc/ghi trực tiếp các bảng
core tương ứng. `oms.id_counters` và `oms.outbox_events` đã tách khỏi core;
audit read/workflow version cũng qua HTTP. OMS không còn đọc/ghi dữ liệu
bảng core; core đọc OMS qua `OmsClient` HTTP cho workflow task/storage.
Order + workflow có hàng đợi bù trừ bền vững
`oms.workflow_compensations`; scheduler OMS retry terminate/revert qua
restart. Baseline schema riêng nằm trong `infra/postgres/init/baseline/`.

Volume mới tự chạy `01-keycloak.sh` rồi `02-ordertower.sh`. Với volume đã
có dữ liệu, điền mật khẩu mới và cập nhật `DATABASE_URL` trong `.env`, sau
đó áp dụng mà không xóa volume:

> Volume cũ đang dùng database chung `ordertower`: chạy `make db-split`
> trước (tạo `ordertower_core`/`ordertower_oms`, copy dữ liệu, cấp quyền),
> cập nhật `.env` rồi `docker compose up -d --build`. `make db-roles` chỉ
> dùng để đồng bộ role/grant sau khi đã tách; script bỏ qua baseline nếu
> schema đã có bảng.

```bash
docker compose up -d --no-deps --wait postgres
docker compose exec -T postgres bash /docker-entrypoint-initdb.d/02-ordertower.sh
docker compose exec -T postgres psql -U ordertower -d postgres -v ON_ERROR_STOP=1 <<'SQL'
\getenv admin_password POSTGRES_PASSWORD
ALTER ROLE ordertower PASSWORD :'admin_password';
SQL
```

Script `02-ordertower.sh` chạy lại được và đồng bộ mật khẩu ứng dụng từ
environment của container. Việc đổi biến `.env` đơn thuần không đổi mật
khẩu đang lưu trong PostgreSQL. Sao lưu trước khi đổi quyền hoặc mật khẩu;
nếu API đang chạy, tạo lại container API sau khi cập nhật kết nối.

Đã kiểm thử trên local ngày 09/11/2026: tạo/ghi/đọc bảng bằng user ứng
dụng trong transaction rollback; từ chối tạo role/database và kết nối
sang Keycloak; mật khẩu quản trị cũ bị từ chối qua mạng Docker. Đăng nhập
demo qua Keycloak/APISIX vẫn thành công. Khởi tạo mới cũng được kiểm thử
trên PostgreSQL cô lập dùng tmpfs, không đụng volume dữ liệu dự án.

### APISIX và một client Keycloak

Ứng dụng dùng public client `ordertower-web` với PKCE. APISIX nhận Bearer
token trên `/api/*` và xác minh chữ ký bằng JWKS, kiểm tra issuer
`http://localhost:9080/realms/ordertower` cùng audience `ordertower-web`.
Chế độ `bearer_only: true` kết hợp `use_jwks: true` không dùng client
secret. Không cần tạo client `ordertower-api`; đây chỉ là ID của route.

Realm JSON có Audience mapper `ordertower-web-audience`. Với realm đã
tồn tại, thêm mapper qua Admin Console:

1. Chọn realm `ordertower` → Clients → `ordertower-web` → Client scopes.
2. Mở `ordertower-web-dedicated` → Mappers → Configure a new mapper → Audience.
3. Đặt Name là `ordertower-web-audience`, Included Client Audience là
   `ordertower-web`, bật Add to access token và tắt Add to ID token, rồi lưu.

Mapper chỉ ảnh hưởng token cấp mới qua `ordertower-web`. Token của Account
Console có audience `account` không đáp ứng kiểm tra này. Các role nghiệp
vụ vẫn nằm trong `resource_access.ordertower-web.roles` khi có trong token;
backend phải kiểm tra quyền và phạm vi dữ liệu.

### Đăng nhập qua Gateway

| Route | Xử lý |
| --- | --- |
| `/realms/*` | Chuyển tới Keycloak; không yêu cầu token; có `limit-req` và request ID |
| `/resources/*` | CSS, JavaScript, ảnh của Keycloak; tách khỏi quota xác thực |
| `/api/*` | Kiểm tra token rồi chuyển tới WAF; WAF route core path → `core-api:3001`, còn lại → `oms-api:3002` |
| `/admin/*`, `/metrics`, `/health` | Không có route public; trả `404` |

Đăng nhập, đăng ký, quên mật khẩu, đổi code lấy token và logout đều dùng
URL `http://localhost:9080/realms/...`. Route `/realms/*` giới hạn theo IP
kết nối: `rate: 5`, `burst: 10`, `nodelay: true`, vượt ngưỡng trả `429`.
Đây là giá trị khởi đầu cho local; cần đo tải trước khi triển khai, nhất
là khi nhiều người dùng chung IP. Giới hạn này không thay thế MFA hay
chống dò mật khẩu của Keycloak.

APISIX ghi đè các header `X-Forwarded-*` trước khi chuyển request. Keycloak
dùng `KC_PROXY_HEADERS=xforwarded`, public hostname `http://localhost:9080`,
admin hostname `http://localhost:8081` và backchannel nội bộ
`http://keycloak:8080`. Discovery nội bộ vẫn công bố issuer public mới.

Để áp dụng thay đổi cho container đang chạy, giữ nguyên database:

```bash
docker compose up -d --no-deps keycloak apisix
docker compose restart apisix
```

Restart APISIX giúp bỏ cache discovery/issuer cũ. Đặt `KEYCLOAK_URL` trong
`.env` thành `http://localhost:9080`, rồi đăng nhập lại để lấy token có
issuer mới. Callback ứng dụng vẫn là `http://localhost:3000/auth/callback`.
Không cần xóa realm hoặc volume.

Kiểm tra nhanh:

```bash
curl -i http://localhost:9080/realms/ordertower/.well-known/openid-configuration
curl -i http://localhost:9080/api/test
docker compose logs -f apisix
```

APISIX đọc `apisix.yaml` ở chế độ standalone; cuối file phải có `#END`.
Request API không có token phải trả `401`. Token hợp lệ hiện đi tới bước
chọn upstream nhưng trả `503` vì backend chưa chạy. Backend NestJS và
callback frontend chưa triển khai; chưa có luồng API end-to-end.

Cấu hình này dành cho local, vẫn dùng HTTP và Keycloak `start-dev`.
Khi public cần HTTPS, cấu hình proxy tin cậy theo mạng triển khai và
đường quản trị riêng. SMTP chưa được cấu hình nên chưa gửi được thư reset.

### Vị trí cấu hình

| File | Trách nhiệm |
| --- | --- |
| [compose.yaml](../compose.yaml) | Khai báo dịch vụ, kết nối và volume |
| [postgres/init/01-keycloak.sh](postgres/init/01-keycloak.sh) | Tạo database và PostgreSQL user `keycloak`; Keycloak tự tạo bảng |
| [postgres/init/02-ordertower.sh](postgres/init/02-ordertower.sh) | Tạo/cập nhật user ứng dụng và giới hạn quyền giữa hai database |
| [keycloak/realm/ordertower-realm.json](keycloak/realm/ordertower-realm.json) | Khai báo realm, client `ordertower-web`, role và tài khoản demo |
| [apisix/config.yaml](apisix/config.yaml) | Bật APISIX standalone, dùng cấu hình tệp |
| [apisix/apisix.yaml](apisix/apisix.yaml) | Route Keycloak, rate limit và xác thực API |

Frontend chưa tích hợp đăng nhập; `/auth/callback` trong JSON là callback
dự kiến. Backend chưa thực thi quyền nghiệp vụ và chưa tạo hồ sơ tài xế,
khách hàng tương ứng với tài khoản Keycloak.

## Các dịch vụ trong Compose

SeaweedFS có healthcheck gọi `http://127.0.0.1:8333/readyz` trong container.
Backend chờ SeaweedFS chuyển sang `healthy` trước khi khởi động và kết nối
qua `S3_ENDPOINT=http://seaweedfs:8333`. Healthcheck không thay thế kiểm thử
upload/download; `depends_on` cũng không tự khởi động lại backend nếu storage
mất kết nối sau đó. Backend cần xử lý lỗi kết nối khi được triển khai.

Kiểm thử SeaweedFS local ngày 09/11/2026: bucket được tạo, healthcheck đạt
`healthy`, upload/download file 1 MiB khớp SHA-256, tải một phần trả `206`.
Access key sai, secret key sai và tải file không có credentials đều bị
từ chối `403`. Sau khi tạo lại riêng container và giữ volume `swdata`,
file vẫn nguyên checksum. File thử đã được xóa (`204`, đọc lại `404`).
Kết nối từ container APISIX đến `seaweedfs:8333/readyz` trả `200`; đây chỉ
là kiểm tra mạng Docker, không phải route storage qua Gateway.
Backend chưa có API upload/download hoặc metadata file trong PostgreSQL,
nên chưa có luồng lưu file end-to-end của ứng dụng.

| Dịch vụ | Phiên bản | Cổng trên máy |
| --- | --- | --- |
| PostgreSQL | 16 | 5432, chỉ loopback |
| Keycloak | 26.8.1 | 8081, chỉ loopback để quản trị; người dùng qua APISIX |
| Apache APISIX | 3.19.0-debian | 9080 |
| SeaweedFS (mini, object storage/S3) | 4.51 | 8333, 8888, 9333 |
| OpenBao (dev) | 2.7.3 | 8200, chỉ loopback |

Lệnh ở bước 2 khởi động PostgreSQL, Keycloak và APISIX. Các dịch vụ còn lại
được khai báo trong Compose; bảng này không xác nhận tích hợp đã hoàn tất.

## Observability và backup

Compose có thêm Prometheus và Grafana:

| Dịch vụ | Cổng local | Ghi chú |
| --- | --- | --- |
| Prometheus | <http://localhost:9090> | scrape `core-api:3001` và `oms-api:3002` (`/api/metrics`) mỗi 15s |
| Grafana | <http://localhost:3002> | admin theo `GRAFANA_ADMIN_USER`/`GRAFANA_ADMIN_PASSWORD`; dashboard `OrderTower API` |

API trả `GET /api/metrics` (Prometheus text) và ghi JSON access log kèm
`requestId`, `tenantId`, user, status, duration. APISIX đã bật `request-id`
cho các route; API giữ nguyên header đó.

Backup/restore database ứng dụng:

```powershell
# Windows
pwsh -NoProfile -File scripts/backup-postgres.ps1
$env:RESTORE_YES='1'; pwsh -NoProfile -File scripts/restore-postgres.ps1 backups/ordertower-<timestamp>.dump
```

```bash
# Linux/WSL có Docker
./scripts/backup-postgres.sh
RESTORE_YES=1 ./scripts/restore-postgres.sh backups/ordertower-<timestamp>.dump
```

Script backup tạo file custom-format + SHA-256; restore dừng API trong lúc
restore rồi bật lại. GitOps manifest cho Prometheus/Grafana và app API/web
nằm ở [`gitops/`](gitops/README.md). App dùng Ingress TLS + NetworkPolicy
default-deny; API chỉ có ClusterIP, chi tiết ở
[`gitops/app/README.md`](gitops/app/README.md).

## OpenBao dev + profile TLS

`openbao` + `openbao-init` seed KV v2 `secret/ordertower` (DB URL, S3 key,
Keycloak admin, demo password). API entrypoint đọc secret khi
`OPENBAO_ENABLED=1`; fallback env nếu tắt. Profile `compose.tls.yaml` chạy
Raft + TLS + AppRole + audit file; chi tiết rotate/token/HSM ở
[`openbao/README.md`](openbao/README.md). Dev server/root token không dùng cho
production. OpenBao (MPL 2.0) thay Vault (BUSL) để giữ lõi nguồn mở.
