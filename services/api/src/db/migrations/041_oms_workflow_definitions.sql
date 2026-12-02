-- SPDX-License-Identifier: Apache-2.0
-- Migration 041 (OMS): bản sao definition BPMN import để oms-api dùng runtime.
--
-- core lưu bản gốc + deployment approval; khi import/activate, core đồng bộ
-- sang OMS qua internal token. Bảng cùng cấu trúc với core để dùng chung
-- PostgresWorkflowDefinitionStore (search_path khác nhau).

CREATE TABLE IF NOT EXISTS oms.workflow_definitions (
  definition_id TEXT NOT NULL,
  version TEXT NOT NULL,
  definition JSONB NOT NULL,
  source TEXT NOT NULL DEFAULT 'bpmn-sync',
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (definition_id, version)
);

CREATE INDEX IF NOT EXISTS idx_oms_workflow_definitions_created
  ON oms.workflow_definitions (created_at DESC);
