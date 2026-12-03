// SPDX-License-Identifier: Apache-2.0
import { Injectable } from '@nestjs/common';
import type { Transactional } from '../db/db.types';
import type {
  NewWorkflowTaskDelegation,
  WorkflowTaskDelegation,
} from './task-delegation.types';

export const WORKFLOW_DELEGATION_STORE = 'WORKFLOW_DELEGATION_STORE';

function toIso(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return value instanceof Date ? value.toISOString() : String(value);
}

function mapRow(row: Record<string, unknown>): WorkflowTaskDelegation {
  return {
    id: Number(row.id),
    instanceId: row.instance_id as string,
    state: row.state as string,
    delegatedBy: row.delegated_by as string,
    delegatedTo: row.delegated_to as string,
    reason: (row.reason as string | null) ?? '',
    createdAt: toIso(row.created_at) ?? '',
    revokedAt: toIso(row.revoked_at),
  };
}

export interface WorkflowDelegationStore {
  save(input: NewWorkflowTaskDelegation): Promise<WorkflowTaskDelegation>;
  listActiveForUser(username: string): Promise<WorkflowTaskDelegation[]>;
  findById(id: number): Promise<WorkflowTaskDelegation | null>;
  revoke(id: number): Promise<boolean>;
}

export class InMemoryWorkflowDelegationStore
  implements WorkflowDelegationStore
{
  private nextId = 1;
  private readonly rows: WorkflowTaskDelegation[] = [];

  async save(
    input: NewWorkflowTaskDelegation,
  ): Promise<WorkflowTaskDelegation> {
    const existing = this.rows.find(
      (row) =>
        row.revokedAt === null &&
        row.instanceId === input.instanceId &&
        row.state === input.state &&
        row.delegatedTo === input.delegatedTo,
    );
    if (existing) {
      return { ...existing };
    }
    const row: WorkflowTaskDelegation = {
      id: this.nextId++,
      ...input,
      createdAt: new Date().toISOString(),
      revokedAt: null,
    };
    this.rows.push(row);
    return { ...row };
  }

  async listActiveForUser(
    username: string,
  ): Promise<WorkflowTaskDelegation[]> {
    return this.rows
      .filter(
        (row) => row.revokedAt === null && row.delegatedTo === username,
      )
      .map((row) => ({ ...row }));
  }

  async findById(id: number): Promise<WorkflowTaskDelegation | null> {
    const row = this.rows.find((item) => item.id === id);
    return row ? { ...row } : null;
  }

  async revoke(id: number): Promise<boolean> {
    const row = this.rows.find(
      (item) => item.id === id && item.revokedAt === null,
    );
    if (!row) {
      return false;
    }
    row.revokedAt = new Date().toISOString();
    return true;
  }
}

@Injectable()
export class PostgresWorkflowDelegationStore
  implements WorkflowDelegationStore
{
  constructor(private readonly db: Transactional) {}

  async save(
    input: NewWorkflowTaskDelegation,
  ): Promise<WorkflowTaskDelegation> {
    const result = await this.db.query(
      `INSERT INTO workflow_task_delegations
         (instance_id, state, delegated_by, delegated_to, reason)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (instance_id, state, delegated_to)
         WHERE revoked_at IS NULL
       DO UPDATE SET reason = EXCLUDED.reason
       RETURNING id, instance_id, state, delegated_by, delegated_to,
                 reason, created_at, revoked_at`,
      [
        input.instanceId,
        input.state,
        input.delegatedBy,
        input.delegatedTo,
        input.reason,
      ],
    );
    return mapRow(result.rows[0] as Record<string, unknown>);
  }

  async listActiveForUser(
    username: string,
  ): Promise<WorkflowTaskDelegation[]> {
    const result = await this.db.query(
      `SELECT id, instance_id, state, delegated_by, delegated_to,
              reason, created_at, revoked_at
         FROM workflow_task_delegations
        WHERE delegated_to = $1 AND revoked_at IS NULL
        ORDER BY id`,
      [username],
    );
    return (result.rows as Array<Record<string, unknown>>).map(mapRow);
  }

  async findById(id: number): Promise<WorkflowTaskDelegation | null> {
    const result = await this.db.query(
      `SELECT id, instance_id, state, delegated_by, delegated_to,
              reason, created_at, revoked_at
         FROM workflow_task_delegations WHERE id = $1`,
      [id],
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;
    return row ? mapRow(row) : null;
  }

  async revoke(id: number): Promise<boolean> {
    const result = await this.db.query(
      `UPDATE workflow_task_delegations
          SET revoked_at = now()
        WHERE id = $1 AND revoked_at IS NULL`,
      [id],
    );
    return (result.rowCount ?? 0) > 0;
  }
}
