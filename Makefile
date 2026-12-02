# SPDX-License-Identifier: Apache-2.0
# Các lệnh vận hành dự án.
.PHONY: up up-build down reset build logs smoke lint release backup restore restore-drill principle-check db-roles db-split db-migrate keycloak-service-role tls-certs tls-pki tls-up tls-down tls-reset tls-smoke test-security lint-deps contracts-update

up:
	docker compose up -d

# Dùng khi vừa đổi Dockerfile/mã nguồn; khác `up` ở chỗ build lại image.
up-build:
	docker compose up -d --build

# Không xóa volume: giữ dữ liệu demo/audit.
down:
	docker compose down

# Xóa toàn bộ volume (Postgres, SeaweedFS, ClamAV, Prometheus, Grafana).
# Chỉ dùng khi muốn seed lại từ đầu; không dùng trong vận hành thường.
reset:
	docker compose down -v

build:
	docker compose build

logs:
	docker compose logs -f --tail=100

smoke:
	bash ./scripts/smoke-test.sh

lint:
	reuse lint

release:
	./scripts/make-release.sh $(VERSION)

backup:
	POSTGRES_DB=ordertower_core ./scripts/backup-postgres.sh
	POSTGRES_DB=ordertower_oms ./scripts/backup-postgres.sh

restore:
	RESTORE_YES=1 ./scripts/restore-postgres.sh $(FILE)

# Tạo/cập nhật role DML-only cho OMS trên volume đã có dữ liệu.
db-roles:
	docker compose exec -T postgres bash /docker-entrypoint-initdb.d/02-ordertower.sh

# Tách database chung ordertower thành ordertower_core + ordertower_oms.
db-split:
	SPLIT_YES=1 ./scripts/split-databases.sh

# Chạy migration/RLS một lần cho từng database vật lý.
db-migrate:
	docker compose run --rm db-migrate

# Gán role dispatcher cho service account ordertower-service (idempotent).
keycloak-service-role:
	./scripts/keycloak-service-role.sh

# TLS/mTLS local: sinh CA/cert, chạy overlay và smoke TLS.
tls-certs:
	bash ./scripts/gen-dev-certs.sh
	bash ./scripts/gen-apisix-tls-config.sh

tls-pki:
	bash ./scripts/gen-pki.sh

tls-up: tls-certs
	docker compose -f compose.yaml -f compose.tls.yaml up -d --build

tls-down:
	docker compose -f compose.yaml -f compose.tls.yaml down

# Xóa cả volume Raft/AppRole của profile TLS.
tls-reset:
	docker compose -f compose.yaml -f compose.tls.yaml down -v

tls-smoke:
	bash ./scripts/smoke-tls.sh

# Nhóm test bảo mật/PII (auth, token nội bộ, roles, PII, tracking, RLS, TLS).
test-security:
	cd services/api && npm test -- --runInBand src/auth src/common/pii.spec.ts src/common/tls.spec.ts src/public-tracking src/assistant/assistant-redaction.spec.ts src/assistant/assistant-guard.spec.ts src/db/tenancy-rls.spec.ts

# Kiểm tra ranh giới module core → OMS.
lint-deps:
	cd services/api && npm run lint:deps

# Cập nhật snapshot contract sau thay đổi API có chủ đích.
contracts-update:
	cd services/api && UPDATE_CONTRACTS=1 npm test -- --runInBand src/openapi/contracts.spec.ts

# Restore drill không downtime: dump -> DB tạm -> so số dòng -> xóa.
restore-drill:
	bash ./scripts/restore-drill.sh

# Kiểm tra 4 nguyên lý trên stack đang chạy.
principle-check:
	bash ./scripts/principle-check.sh
