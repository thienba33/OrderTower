-- SPDX-License-Identifier: Apache-2.0
-- Migration 056: thêm cột quyết định duyệt/từ chối cho hàng chờ duyệt
-- ticket (chỉ ticket hủy/hoàn). Ticket luồng cũ và ticket đang chờ
-- duyệt thì 3 cột đều NULL. Không đổi dữ liệu cũ, không thêm ràng buộc
-- NOT NULL để seed cũ và ticket cũ vẫn đọc được.
ALTER TABLE oms.tickets ADD COLUMN decided_by TEXT;
ALTER TABLE oms.tickets ADD COLUMN decided_at TIMESTAMPTZ;
ALTER TABLE oms.tickets ADD COLUMN decision_reason TEXT;
