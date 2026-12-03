-- SPDX-License-Identifier: Apache-2.0
-- Migration 035: cho phép core relay đọc/ghi outbox của mọi tenant.
--
-- outbox_events vẫn bật RLS cho role OMS (chỉ thấy tenant hiện tại), nhưng
-- core relay chạy nền không có tenant request nên cần policy riêng cho role
-- sở hữu ordertower_app. Policy này không mở quyền cho ordertower_oms.

DROP POLICY IF EXISTS outbox_relay_all ON core.outbox_events;
CREATE POLICY outbox_relay_all ON core.outbox_events
  FOR ALL TO ordertower_app
  USING (true)
  WITH CHECK (true);
