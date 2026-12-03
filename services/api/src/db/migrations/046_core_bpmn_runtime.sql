-- SPDX-License-Identifier: Apache-2.0
-- Migration 046: runtime BPMN 2.0 thật (bpmn-engine) cho definition nhập từ BPMN.
-- State engine được serialize vào JSONB để restart vẫn tiếp tục được; đây là
-- runtime song song, không thay state machine JSON của order-flow.

CREATE TABLE IF NOT EXISTS core.bpmn_runtime_instances (
  id TEXT NOT NULL,
  definition_id TEXT NOT NULL,
  version TEXT NOT NULL,
  business_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running',
  state JSONB NOT NULL,
  tasks JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS idx_bpmn_runtime_instances_business
  ON core.bpmn_runtime_instances (definition_id, business_key);
