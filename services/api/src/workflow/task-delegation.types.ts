// SPDX-License-Identifier: Apache-2.0

export interface WorkflowTaskDelegation {
  id: number;
  instanceId: string;
  state: string;
  delegatedBy: string;
  delegatedTo: string;
  reason: string;
  createdAt: string;
  revokedAt: string | null;
}

export interface NewWorkflowTaskDelegation {
  instanceId: string;
  state: string;
  delegatedBy: string;
  delegatedTo: string;
  reason: string;
}
