-- SPDX-License-Identifier: Apache-2.0
-- Migration 057 (core): mặc định workflow order-flow chạy v3 trên DB mới.
-- v3 mở quyền xác nhận địa chỉ cho Quản trị viên và Quản lý (PR #194) nên DB
-- mới tạo xong đã chạy v3, không cần kích hoạt tay sau reset. Chỉ ghi khi
-- chưa có dòng active nào: DB cũ giữ nguyên quyết định deploy đã có.
-- Version sau (v4...) vẫn phải qua luồng phê duyệt deployment-request, vì đã
-- có dòng active trong bảng thì fallback không tự nhảy lên version mới.
INSERT INTO core.workflow_active_versions (definition_id, version, updated_by)
VALUES ('order-flow', 'v3', 'seed')
ON CONFLICT (definition_id) DO NOTHING;
