// SPDX-License-Identifier: Apache-2.0
import type { Caller } from '../auth/auth.types';

// Hành động bù trừ workflow khi transaction order của OMS rollback sau khi
// core đã tạo instance hoặc đã chuyển trạng thái.
export type WorkflowCompensationAction = 'terminate' | 'revert';

export type WorkflowCompensationStatus = 'pending' | 'processed' | 'dead';

export interface WorkflowCompensationPayload {
  instanceId: string;
  caller: Caller;
  reason: string;
  // Chỉ dùng cho action 'revert': trạng thái core đã chuyển tới.
  expectedTo?: string;
}

export interface NewWorkflowCompensation {
  action: WorkflowCompensationAction;
  payload: WorkflowCompensationPayload;
  maxAttempts?: number;
}

export interface WorkflowCompensation {
  id: number;
  action: WorkflowCompensationAction;
  payload: WorkflowCompensationPayload;
  status: WorkflowCompensationStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string | null;
  createdAt: string;
  processedAt: string | null;
  lastError: string | null;
  tenantId: string;
}

export interface WorkflowCompensationRunResult {
  processed: number;
  retried: number;
  deadLetter: number;
}
