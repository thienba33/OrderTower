-- SPDX-License-Identifier: Apache-2.0
-- Migration 047: phiên bản tài liệu. Mỗi file có document_id ổn định,
-- version tăng dần và is_current đánh dấu bản mới nhất.

ALTER TABLE core.files
  ADD COLUMN IF NOT EXISTS document_id TEXT;
ALTER TABLE core.files
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE core.files
  ADD COLUMN IF NOT EXISTS is_current BOOLEAN NOT NULL DEFAULT true;

UPDATE core.files
   SET document_id = id
 WHERE document_id IS NULL;

ALTER TABLE core.files
  ALTER COLUMN document_id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_files_document_version
  ON core.files (document_id, version);
CREATE INDEX IF NOT EXISTS idx_files_document_current
  ON core.files (document_id, is_current);
