-- SPDX-License-Identifier: Apache-2.0
-- Migration 026: nhật ký cuộc gọi điều chỉnh đơn (call_logs.order_action,
-- order_action_detail). Đơn cũ ghi trước migration này không có điều chỉnh
-- thì về 'none'/null, giữ đúng hành vi cũ.

ALTER TABLE call_logs
  ADD COLUMN IF NOT EXISTS order_action TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS order_action_detail TEXT;
