-- SPDX-License-Identifier: Apache-2.0
-- Migration 024: hội thoại assistant lưu server-side.
-- Client chỉ giữ conversationId; lịch sử do backend đọc/ghi, không tin turns
-- từ client. TTL để tránh giữ nội dung chat quá lâu.

CREATE TABLE IF NOT EXISTS assistant_conversations (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'default',
  user_id TEXT NOT NULL,
  turns JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS idx_assistant_conversations_user
  ON assistant_conversations (tenant_id, user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_assistant_conversations_expiry
  ON assistant_conversations (expires_at);
