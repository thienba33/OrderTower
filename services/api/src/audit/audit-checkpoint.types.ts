// SPDX-License-Identifier: Apache-2.0

export interface AuditCheckpoint {
  id: number;
  seq: number;
  hash: string;
  checked: number;
  objectKey: string;
  createdAt: string;
  createdBy: string;
}

export interface NewAuditCheckpoint {
  seq: number;
  hash: string;
  checked: number;
  objectKey: string;
  createdBy: string;
}

export interface AuditCheckpointVerifyResult {
  valid: boolean;
  checkpoint: AuditCheckpoint;
  objectMatches: boolean;
  chainValid: boolean;
}
