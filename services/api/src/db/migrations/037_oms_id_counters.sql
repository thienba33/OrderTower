-- SPDX-License-Identifier: Apache-2.0
-- Migration 037: id counters riêng của OMS trong schema `oms`.
--
-- OMS dùng DH/LS/AR; core dùng WF cho workflow. Tách bảng để OMS không ghi
-- core.id_counters. Seed theo ID lớn nhất đang có để không cấp trùng sau khi
-- chuyển đổi (value = ID kế tiếp).

CREATE TABLE IF NOT EXISTS oms.id_counters (
  name TEXT NOT NULL,
  value BIGINT NOT NULL,
  PRIMARY KEY (name)
);

INSERT INTO oms.id_counters (name, value)
SELECT 'order:DH',
       COALESCE(MAX((substring(id from 4))::bigint), 1000) + 1
  FROM oms.orders
 WHERE id LIKE 'DH-%' AND substring(id from 4) ~ '^[0-9]+$'
ON CONFLICT (name) DO NOTHING;

INSERT INTO oms.id_counters (name, value)
SELECT 'order:LS',
       COALESCE(MAX((substring(id from 4))::bigint), 1000) + 1
  FROM oms.orders
 WHERE id LIKE 'LS-%' AND substring(id from 4) ~ '^[0-9]+$'
ON CONFLICT (name) DO NOTHING;

INSERT INTO oms.id_counters (name, value)
SELECT 'archive_run',
       COALESCE(MAX((substring(id from 4))::bigint), 1000) + 1
  FROM oms.archive_runs
 WHERE id LIKE 'AR-%' AND substring(id from 4) ~ '^[0-9]+$'
ON CONFLICT (name) DO NOTHING;
