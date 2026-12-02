// SPDX-License-Identifier: Apache-2.0
import { Injectable } from '@nestjs/common';
import type { Transactional } from '../db/db.types';
import type {
  AuditCheckpoint,
  NewAuditCheckpoint,
} from './audit-checkpoint.types';

export const AUDIT_CHECKPOINT_STORE = 'AUDIT_CHECKPOINT_STORE';

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function mapRow(row: Record<string, unknown>): AuditCheckpoint {
  return {
    id: Number(row.id),
    seq: Number(row.seq),
    hash: row.hash as string,
    checked: Number(row.checked),
    objectKey: row.object_key as string,
    replicaKey: (row.replica_key as string | null) ?? null,
    sha256: (row.sha256 as string | null) ?? '',
    createdAt: toIso(row.created_at),
    createdBy: row.created_by as string,
  };
}

export interface AuditCheckpointStore {
  save(input: NewAuditCheckpoint): Promise<AuditCheckpoint>;
  list(limit: number): Promise<AuditCheckpoint[]>;
  findById(id: number): Promise<AuditCheckpoint | null>;
}

export class InMemoryAuditCheckpointStore implements AuditCheckpointStore {
  private nextId = 1;
  private readonly checkpoints: AuditCheckpoint[] = [];

  async save(input: NewAuditCheckpoint): Promise<AuditCheckpoint> {
    const checkpoint: AuditCheckpoint = {
      id: this.nextId++,
      ...input,
      createdAt: new Date().toISOString(),
    };
    this.checkpoints.push(checkpoint);
    return { ...checkpoint };
  }

  async list(limit: number): Promise<AuditCheckpoint[]> {
    return this.checkpoints
      .slice()
      .sort((a, b) => b.id - a.id)
      .slice(0, limit)
      .map((checkpoint) => ({ ...checkpoint }));
  }

  async findById(id: number): Promise<AuditCheckpoint | null> {
    const found = this.checkpoints.find((checkpoint) => checkpoint.id === id);
    return found ? { ...found } : null;
  }
}

@Injectable()
export class PostgresAuditCheckpointStore implements AuditCheckpointStore {
  constructor(private readonly db: Transactional) {}

  async save(input: NewAuditCheckpoint): Promise<AuditCheckpoint> {
    const result = await this.db.query(
      `INSERT INTO audit_checkpoints
         (seq, hash, checked, object_key, replica_key, sha256, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, seq, hash, checked, object_key, replica_key, sha256,
                 created_at, created_by`,
      [
        input.seq,
        input.hash,
        input.checked,
        input.objectKey,
        input.replicaKey,
        input.sha256,
        input.createdBy,
      ],
    );
    return mapRow(result.rows[0] as Record<string, unknown>);
  }

  async list(limit: number): Promise<AuditCheckpoint[]> {
    const result = await this.db.query(
      `SELECT id, seq, hash, checked, object_key, replica_key, sha256,
              created_at, created_by
         FROM audit_checkpoints ORDER BY id DESC LIMIT $1`,
      [limit],
    );
    return (result.rows as Array<Record<string, unknown>>).map(mapRow);
  }

  async findById(id: number): Promise<AuditCheckpoint | null> {
    const result = await this.db.query(
      `SELECT id, seq, hash, checked, object_key, replica_key, sha256,
              created_at, created_by
         FROM audit_checkpoints WHERE id = $1`,
      [id],
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;
    return row ? mapRow(row) : null;
  }
}
