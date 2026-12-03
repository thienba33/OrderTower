-- SPDX-License-Identifier: Apache-2.0
-- Migration 032: chuyển toàn bộ bảng OMS sang schema `oms`.
--
-- Sau 031, bảng lõi đã ở schema `core`. Bước này đưa bảng nghiệp vụ OMS ra
-- khỏi `public`, để `public` chỉ còn `schema_migrations` và việc tách
-- database sau này là thao tác trên hai schema rõ ràng.
--
-- core-api dùng search_path=core,oms,public (workflow/storage cần đọc orders,
-- shipments); oms-api dùng oms,core,public. Migration luôn chạy với public.

CREATE SCHEMA IF NOT EXISTS oms;
COMMENT ON SCHEMA oms IS 'Tier 3 OMS data: orders, inventory, shipments, customers, analytics, assistant';

ALTER TABLE IF EXISTS public.address_proposals SET SCHEMA oms;
ALTER TABLE IF EXISTS public.ai_assignment_proposals SET SCHEMA oms;
ALTER TABLE IF EXISTS public.archive_runs SET SCHEMA oms;
ALTER TABLE IF EXISTS public.assignments SET SCHEMA oms;
ALTER TABLE IF EXISTS public.assistant_conversations SET SCHEMA oms;
ALTER TABLE IF EXISTS public.assistant_rate_limits SET SCHEMA oms;
ALTER TABLE IF EXISTS public.assistant_write_drafts SET SCHEMA oms;
ALTER TABLE IF EXISTS public.automation_runs SET SCHEMA oms;
ALTER TABLE IF EXISTS public.bi_feedback SET SCHEMA oms;
ALTER TABLE IF EXISTS public.bi_recommendations SET SCHEMA oms;
ALTER TABLE IF EXISTS public.call_logs SET SCHEMA oms;
ALTER TABLE IF EXISTS public.channels SET SCHEMA oms;
ALTER TABLE IF EXISTS public.customers SET SCHEMA oms;
ALTER TABLE IF EXISTS public.delivery_events SET SCHEMA oms;
ALTER TABLE IF EXISTS public.drivers SET SCHEMA oms;
ALTER TABLE IF EXISTS public.dx_score_snapshots SET SCHEMA oms;
ALTER TABLE IF EXISTS public.inventory SET SCHEMA oms;
ALTER TABLE IF EXISTS public.order_archive_manifest SET SCHEMA oms;
ALTER TABLE IF EXISTS public.order_history SET SCHEMA oms;
ALTER TABLE IF EXISTS public.orders SET SCHEMA oms;
ALTER TABLE IF EXISTS public.restricted_flags SET SCHEMA oms;
ALTER TABLE IF EXISTS public.returns SET SCHEMA oms;
ALTER TABLE IF EXISTS public.shipment_history SET SCHEMA oms;
ALTER TABLE IF EXISTS public.shipments SET SCHEMA oms;
ALTER TABLE IF EXISTS public.telemetry_readings SET SCHEMA oms;
ALTER TABLE IF EXISTS public.tickets SET SCHEMA oms;
ALTER TABLE IF EXISTS public.vehicles SET SCHEMA oms;
