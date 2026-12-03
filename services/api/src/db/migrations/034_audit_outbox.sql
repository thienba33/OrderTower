-- SPDX-License-Identifier: Apache-2.0
-- Migration 034: idempotency cho audit outbox.
--
-- OMS ghi audit qua outbox_events (AUDIT_MODE=outbox); core relay đọc event
-- và append vào audit_log. Nếu relay crash sau khi append nhưng trước khi
-- markProcessed, lần retry không được tạo bản ghi trùng. Cột source_event_id
-- giữ id outbox và có unique index (NULL cho bản ghi audit trực tiếp).

ALTER TABLE IF EXISTS core.audit_log
  ADD COLUMN IF NOT EXISTS source_event_id BIGINT;

CREATE UNIQUE INDEX IF NOT EXISTS ux_audit_log_source_event_id
  ON core.audit_log (source_event_id);
