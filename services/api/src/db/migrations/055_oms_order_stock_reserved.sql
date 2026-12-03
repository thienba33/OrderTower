-- SPDX-License-Identifier: Apache-2.0
-- Migration 055: cờ đơn đã giữ hàng từ lúc tạo (stock_reserved).
-- Giữ hàng từ lúc tạo đơn: create() tăng reserved của kho nhưng chưa trừ
-- stock; lúc đóng gói, đơn có cờ này chỉ chuyển giữ thành xuất kho
-- (consumeReserved), đơn cũ không có cờ (FALSE) chỉ trừ stock
-- (deductForPacking). Đơn cũ tạo trước migration này về FALSE nên hành vi
-- đóng gói/hủy của chúng không đổi.
ALTER TABLE oms.orders
  ADD COLUMN IF NOT EXISTS stock_reserved BOOLEAN NOT NULL DEFAULT FALSE;
