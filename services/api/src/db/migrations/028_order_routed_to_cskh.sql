-- SPDX-License-Identifier: Apache-2.0
-- Migration 027: đơn lỗi tách chuyển sang hàng chờ CSKH
-- (orders.routed_to_cskh_at). Cột nullable, đơn cũ và đơn mới đều về null
-- khi chưa chuyển; chỉ là cờ ghi nhận, không đổi trạng thái/tin cậy/lỗi.

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS routed_to_cskh_at TIMESTAMPTZ;
