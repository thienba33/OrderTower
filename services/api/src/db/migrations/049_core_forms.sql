-- SPDX-License-Identifier: Apache-2.0
-- Migration 049: form designer + submission cho Tier 2 workspace.
-- fields là JSONB mô tả field; data là JSONB câu trả lời.

CREATE TABLE IF NOT EXISTS core.form_definitions (
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'draft',
  fields JSONB NOT NULL,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS idx_form_definitions_status
  ON core.form_definitions (status, updated_at DESC);

CREATE TABLE IF NOT EXISTS core.form_submissions (
  id TEXT NOT NULL,
  form_id TEXT NOT NULL REFERENCES core.form_definitions (id),
  form_version INTEGER NOT NULL,
  data JSONB NOT NULL,
  submitted_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS idx_form_submissions_form
  ON core.form_submissions (form_id, created_at DESC);
