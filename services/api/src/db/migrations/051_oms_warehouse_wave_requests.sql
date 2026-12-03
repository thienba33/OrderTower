-- SPDX-License-Identifier: Apache-2.0
-- Migration 051: yêu cầu nhận đợt mới của nhân viên kho
-- (warehouse_wave_requests). Nhân viên đóng xong đợt thì gửi yêu cầu để
-- Điều phối viên biết mà chia đợt tiếp; mỗi người tối đa 1 yêu cầu đang
-- chờ (rào ở service, không đặt unique vì yêu cầu đã xử lý được giữ lại
-- làm lịch sử). Không đặt khóa ngoại, tham chiếu kiểm tra ở service (theo
-- quy ước migration 010).
CREATE TABLE IF NOT EXISTS oms.warehouse_wave_requests (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'default',
  username TEXT NOT NULL,
  status TEXT NOT NULL,
  requested_at TIMESTAMPTZ NOT NULL,
  resolved_at TIMESTAMPTZ,
  resolved_proposal_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE INDEX IF NOT EXISTS idx_warehouse_wave_requests_status
  ON oms.warehouse_wave_requests (status);
CREATE INDEX IF NOT EXISTS idx_warehouse_wave_requests_username
  ON oms.warehouse_wave_requests (username);
