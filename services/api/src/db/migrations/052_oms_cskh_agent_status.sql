-- SPDX-License-Identifier: Apache-2.0
-- Migration 052: trạng thái nhận cuộc gọi của nhân viên CSKH
-- (cskh_agent_status). Mỗi nhân viên 1 dòng, username là khóa chính;
-- trạng thái chỉ có 3 mức 'Sẵn sàng' | 'Đang gọi' | 'Tạm dừng'. Không
-- đặt khóa ngoại, tham chiếu kiểm tra ở service (theo quy ước migration
-- 010).
CREATE TABLE IF NOT EXISTS oms.cskh_agent_status (
  username TEXT NOT NULL,
  status TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (username)
);
