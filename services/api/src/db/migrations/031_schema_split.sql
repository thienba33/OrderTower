-- SPDX-License-Identifier: Apache-2.0
-- Migration 031: tách schema dữ liệu Tier 1 (core) khỏi OMS (public).
--
-- Giai đoạn 2a: cùng một PostgreSQL nhưng core table nằm ở schema `core`,
-- OMS table vẫn ở `public`. Core app chạy với search_path=core,public;
-- OMS app chạy với search_path=public,core. Nhờ đó core-api không đọc/ghi
-- nhầm bảng OMS và OMS vẫn dùng core service trong cùng transaction.
--
-- Giai đoạn 2b (sau) sẽ thay shared kernel bằng CoreClient/outbox và tách
-- database/role hoàn toàn.

CREATE SCHEMA IF NOT EXISTS core;
COMMENT ON SCHEMA core IS 'Tier 1 DX-OS core data: workflow, approval, audit, files, notification, outbox';

ALTER TABLE IF EXISTS public.workflow_instances SET SCHEMA core;
ALTER TABLE IF EXISTS public.workflow_instance_history SET SCHEMA core;
ALTER TABLE IF EXISTS public.workflow_active_versions SET SCHEMA core;
ALTER TABLE IF EXISTS public.approvals SET SCHEMA core;
ALTER TABLE IF EXISTS public.audit_log SET SCHEMA core;
ALTER TABLE IF EXISTS public.files SET SCHEMA core;
ALTER TABLE IF EXISTS public.notifications SET SCHEMA core;
ALTER TABLE IF EXISTS public.outbox_events SET SCHEMA core;
ALTER TABLE IF EXISTS public.id_counters SET SCHEMA core;
