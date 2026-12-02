-- SPDX-License-Identifier: Apache-2.0
-- Migration 048: checkpoint audit có hash nội dung + replica object storage.
-- sha256 giúp phát hiện sửa object; replica_key trỏ bản sao ở bucket/endpoint
-- khác (production nên là vùng/account riêng).

ALTER TABLE core.audit_checkpoints
  ADD COLUMN IF NOT EXISTS sha256 TEXT NOT NULL DEFAULT '';
ALTER TABLE core.audit_checkpoints
  ADD COLUMN IF NOT EXISTS replica_key TEXT;
