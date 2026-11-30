-- SPDX-License-Identifier: Apache-2.0
-- Migration 026: draft write của assistant (Phase 1: restock proposal).
-- AI chỉ tạo draft; user có quyền ghi xác nhận; backend mới commit.

CREATE TABLE IF NOT EXISTS assistant_write_drafts (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'default',
  created_by TEXT NOT NULL,
  type TEXT NOT NULL,
  status TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  idempotency_key TEXT NOT NULL,
  payload JSONB NOT NULL,
  result JSONB,
  expires_at TIMESTAMPTZ NOT NULL,
  confirmed_by TEXT,
  confirmed_at TIMESTAMPTZ,
  cancelled_by TEXT,
  cancelled_at TIMESTAMPTZ,
  applied_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_assistant_write_drafts_user
  ON assistant_write_drafts (tenant_id, created_by, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_assistant_write_drafts_expiry
  ON assistant_write_drafts (expires_at);
