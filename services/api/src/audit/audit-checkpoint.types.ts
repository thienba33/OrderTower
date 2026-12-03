// SPDX-License-Identifier: Apache-2.0

export interface AuditCheckpoint {
  id: number;
  seq: number;
  hash: string;
  checked: number;
  objectKey: string;
  replicaKey: string | null;
  sha256: string;
  createdAt: string;
  createdBy: string;
}

export interface NewAuditCheckpoint {
  seq: number;
  hash: string;
  checked: number;
  objectKey: string;
  replicaKey: string | null;
  sha256: string;
  createdBy: string;
}

export interface AuditCheckpointVerifyResult {
  valid: boolean;
  checkpoint: AuditCheckpoint;
  objectMatches: boolean;
  replicaMatches: boolean;
  chainValid: boolean;
}
