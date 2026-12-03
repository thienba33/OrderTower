<!-- SPDX-License-Identifier: Apache-2.0 -->
# Backup và restore drill

## Compose/local

```bash
make backup
# kiểm tra file + SHA-256
ls -lh backups/
sha256sum backups/ordertower_core-*.dump   # hoặc Get-FileHash trên Windows
```

Restore drill (dừng API trong lúc restore):

```bash
RESTORE_YES=1 ./scripts/restore-postgres.sh backups/ordertower_core-<timestamp>.dump
make smoke
curl -fsS http://localhost:9080/api/audit/verify
```

Checklist:

- [ ] Backup có SHA-256 và `pg_restore --list` đọc được.
- [ ] Restore vào DB sạch; đếm lại `orders`, `audit_log`, `files`.
- [ ] Audit chain `valid=true`; checkpoint gần nhất khớp object storage.
- [ ] Smoke + đăng nhập + upload tài liệu + workflow transition pass.
- [ ] Ghi thời gian restore (RTO) và dữ liệu mất tối đa (RPO) vào biên bản.

## Kubernetes

1. Cài Velero + CRD, cấu hình StorageLocation S3; apply
   `infra/gitops/backup/velero-schedule.yaml`.
2. Tạo stanza pgBackRest và secret `ordertower-pgbackrest`; apply
   `infra/gitops/backup/pgbackrest-cronjob.yaml`.
3. Drill: restore Velero vào namespace tạm `ordertower-restore`, trỏ
   `DATABASE_URL` sang bản pgBackRest restore, chạy smoke trước khi cutover.
4. Không restore đè production khi chưa có xác nhận và backup mới.

## CI drill

Workflow `.github/workflows/dr-drill.yml` (`workflow_dispatch`) dựng Postgres
sạch + migration rồi chạy `scripts/restore-drill.sh`; có thể bật `schedule`
hằng tuần khi runner CI đã ổn định. Trên cluster thật, thay bằng Velero/
pgBackRest drill vào namespace tạm.

## Lưu ý

- Compose dùng script backup hiện có; manifest K8s là mẫu, cần S3/StorageClass
  thật và secret của môi trường.
- Backup phải mã hóa khi ra khỏi cluster; bật versioning/Object Lock cho
  bucket backup nếu có.
