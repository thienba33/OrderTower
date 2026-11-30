-- SPDX-License-Identifier: Apache-2.0
-- Migration 027: sourceRef cho lịch sử đơn.
-- Dùng để idempotency khi assistant draft huỷ đơn (assistant-draft:<id>).

ALTER TABLE order_history
  ADD COLUMN IF NOT EXISTS source_ref TEXT;

CREATE INDEX IF NOT EXISTS idx_order_history_source_ref
  ON order_history (order_id, source_ref)
  WHERE source_ref IS NOT NULL;
