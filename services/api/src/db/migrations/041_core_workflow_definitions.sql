-- SPDX-License-Identifier: Apache-2.0
-- Migration 041: định nghĩa workflow nhập từ BPMN, lưu trong DB.
--
-- File JSON vẫn là nguồn mặc định khi deploy; bảng này giữ các version mới
-- được import từ BPMN để deployment approval có thể kích hoạt mà không cần
-- build lại image. Engine vẫn chạy state machine JSON sau khi parse.

CREATE TABLE IF NOT EXISTS core.workflow_definitions (
  definition_id TEXT NOT NULL,
  version TEXT NOT NULL,
  definition JSONB NOT NULL,
  source TEXT NOT NULL DEFAULT 'bpmn',
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (definition_id, version)
);

CREATE INDEX IF NOT EXISTS idx_workflow_definitions_created
  ON core.workflow_definitions (created_at DESC);
