-- SPDX-License-Identifier: Apache-2.0
-- Migration 053: điều xe theo đợt (dispatch_waves, dispatch_wave_items,
-- dispatch_wave_requests). Đợt giao tối đa 10 đơn, giao cho 1 tài xế và 1
-- xe; tài xế giao xong đợt thì gửi yêu cầu nhận đợt mới, mỗi người tối đa
-- 1 yêu cầu đang chờ (rào ở service, không đặt unique vì yêu cầu đã xử lý
-- được giữ lại làm lịch sử). Không đặt khóa ngoại, tham chiếu kiểm tra ở
-- service (theo quy ước migration 010).
CREATE TABLE IF NOT EXISTS oms.dispatch_waves (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'default',
  driver_id TEXT NOT NULL,
  vehicle_id TEXT NOT NULL,
  status TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  PRIMARY KEY (id)
);
CREATE INDEX IF NOT EXISTS idx_dispatch_waves_driver
  ON oms.dispatch_waves (driver_id);
CREATE INDEX IF NOT EXISTS idx_dispatch_waves_status
  ON oms.dispatch_waves (status);

CREATE TABLE IF NOT EXISTS oms.dispatch_wave_items (
  wave_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  shipment_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (wave_id, order_id)
);
CREATE INDEX IF NOT EXISTS idx_dispatch_wave_items_order
  ON oms.dispatch_wave_items (order_id);
CREATE INDEX IF NOT EXISTS idx_dispatch_wave_items_shipment
  ON oms.dispatch_wave_items (shipment_id);

CREATE TABLE IF NOT EXISTS oms.dispatch_wave_requests (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'default',
  username TEXT NOT NULL,
  status TEXT NOT NULL,
  requested_at TIMESTAMPTZ NOT NULL,
  resolved_at TIMESTAMPTZ,
  resolved_wave_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE INDEX IF NOT EXISTS idx_dispatch_wave_requests_status
  ON oms.dispatch_wave_requests (status);
CREATE INDEX IF NOT EXISTS idx_dispatch_wave_requests_username
  ON oms.dispatch_wave_requests (username);
