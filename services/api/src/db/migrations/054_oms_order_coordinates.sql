-- SPDX-License-Identifier: Apache-2.0
-- Migration 054: tọa độ giao hàng cho địa chỉ đã tách/xác nhận
-- (address_latitude/address_longitude, nullable). Tọa độ lấy 1 lần
-- bằng Nominatim lúc tách/xác nhận địa chỉ rồi lưu lại (xem
-- GeocodeService và OrdersService.update); màn tài xế chỉ đọc 2 cột
-- này, không geocode lại mỗi lần mở màn. Đơn cũ chưa có tọa độ về
-- null và lấy tọa độ bằng script backfill
-- (services/api/scripts/backfill-coordinates.mjs), không gọi mạng
-- trong migration. Đơn null tọa độ thì không lên bản đồ.
ALTER TABLE oms.orders
  ADD COLUMN IF NOT EXISTS address_latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS address_longitude DOUBLE PRECISION;
