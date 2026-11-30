-- SPDX-License-Identifier: Apache-2.0
-- Migration 028: nhật ký cuộc gọi lưu mã phê duyệt hủy
-- (call_logs.cancel_approval_id). Log hủy chỉ gửi yêu cầu chờ duyệt
-- (không hủy trực tiếp) thì lưu mã yêu cầu để lịch sử liên hệ hiện
-- đúng sau khi tải lại trang; log cũ và log hủy trực tiếp về null.

ALTER TABLE call_logs
  ADD COLUMN IF NOT EXISTS cancel_approval_id TEXT;
