<!-- SPDX-License-Identifier: Apache-2.0 -->
# Backup/DR manifests (Phase 5)

Đây là manifest mẫu cho cụm Kubernetes thật; không nằm trong kustomization
app vì cần CRD Velero, StorageClass/S3 và secret pgBackRest của môi trường.

- `velero-schedule.yaml`: backup namespace `ordertower` hằng ngày, giữ 30 ngày.
- `pgbackrest-cronjob.yaml`: full backup PostgreSQL hằng ngày; secret
  `ordertower-pgbackrest` cần các khóa `PGBACKREST_REPO1_S3_KEY`,
  `PGBACKREST_REPO1_S3_KEY_SECRET`, `PGBACKREST_REPO1_S3_BUCKET`,
  `PGBACKREST_REPO1_S3_ENDPOINT`, `PGBACKREST_DB_HOST`,
  `PGBACKREST_DB_USER`, `PGBACKREST_DB_PASSWORD`.
- Restore drill: xem `docs/backup-restore.md`.
