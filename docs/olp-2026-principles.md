<!-- SPDX-License-Identifier: Apache-2.0 -->
# Bốn nguyên lý DX-OS - bằng chứng

Chạy trên stack compose:

```bash
make principle-check
make restore-drill
make smoke
# TLS/mTLS profile
make tls-up && make tls-smoke
```

## (i) Vòng đời dữ liệu

- OLTP: `orders`, `shipments`, `inventory` trong `ordertower_oms`.
- Archive: `ArchiveService` ghi Parquet lên S3; `archive_runs` + `order_archive_manifest`.
- Cold query: Parquet reader + DuckDB CLI trong `insight-api`
  (`GET /api/archive/orders/duckdb`).
- Retention: file retention scheduler + audit WORM.
- Bằng chứng: `principle-check` báo archive run/manifest + DuckDB; `archive-duckdb.spec`.

## (ii) IT + OT

- HTTP ingest + MQTT Mosquitto (`TelemetryMqttService`).
- Twin/NGSI-LD: `/api/twins/vehicles`, `/api/ngsi-ld/v1/entities`.
- PostGIS: `oms.telemetry_readings.geom Point(4326)` + GIST; GeoJSON
  `/api/telemetry/map`.
- Bằng chứng: `principle-check` publish MQTT rồi kiểm tra geom;
  `/api/telemetry/map` trả GeoJSON; bản đồ đội xe ở `/fleet-twin`.

## (iii) Quản trị dữ liệu

- Catalog/quality: `/api/catalog/tables`, `/api/catalog/quality`.
- Data contract: `packages/contracts` snapshot OpenAPI + JSON Schema.
- Lineage: `/api/bi/lineage` từ snapshot -> order -> audit -> archive ->
  recommendation/feedback.
- Bằng chứng: `principle-check` đếm snapshot/recommendation/audit/archive;
  `bi-lineage` + `contracts.spec`.

## (iv) Zero-trust + GitOps + DR

- Keycloak SSO/MFA, APISIX/WAF, ClamAV, OpenBao, RLS/PII, TLS/mTLS profile,
  PKI 2 tầng, NetworkPolicy/ArgoCD manifest.
- Backup/DR: Velero/pgBackRest/cert-manager manifest; `restore-drill.sh`
  (dump -> DB tạm -> so số dòng -> xóa); workflow `dr-drill.yml`.
- Bằng chứng: `principle-check` kiểm tra service bảo vệ; `make restore-drill`;
  `make tls-smoke`.

## Ghi chú

- `insight-api` đang dùng chung provider/DB OMS giai đoạn chuyển tiếp; đã tách
  deployable/route khỏi `oms-api`.
- MQTT/PostGIS là local demo; production cần TLS/ACL và cluster thật.
- Velero/pgBackRest/cert-manager mới là manifest + drill local, chưa apply
  cluster thật.
