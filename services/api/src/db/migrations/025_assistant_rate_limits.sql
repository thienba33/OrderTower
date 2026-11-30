-- SPDX-License-Identifier: Apache-2.0
-- Migration 025: rate limit assistant phân tán theo user/window phút.
-- Thay cho Map in-memory để nhiều API replica vẫn đếm chung.

CREATE TABLE IF NOT EXISTS assistant_rate_limits (
  tenant_id TEXT NOT NULL DEFAULT 'default',
  user_id TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, user_id, window_start)
);

CREATE INDEX IF NOT EXISTS idx_assistant_rate_limits_window
  ON assistant_rate_limits (window_start);
