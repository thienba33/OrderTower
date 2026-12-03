// SPDX-License-Identifier: Apache-2.0
import { Injectable } from '@nestjs/common';
import type { Queryable, Transactional } from '../db/db.types';
import type {
  NewWorkflowCompensation,
  WorkflowCompensation,
  WorkflowCompensationAction,
  WorkflowCompensationPayload,
  WorkflowCompensationStatus,
} from './workflow-compensation.types';

export const WORKFLOW_COMPENSATION_STORE = 'WORKFLOW_COMPENSATION_STORE';

const DEFAULT_MAX_ATTEMPTS = 5;
const RETRY_BASE_SECONDS = 10;
const MAX_RETRY_SECONDS = 300;

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function parsePayload(value: unknown): WorkflowCompensationPayload {
  if (typeof value === 'string') {
    return JSON.parse(value) as WorkflowCompensationPayload;
  }
  return (value ?? {}) as WorkflowCompensationPayload;
}

function mapRow(row: Record<string, unknown>): WorkflowCompensation {
  return {
    id: Number(row.id),
    action: row.action as WorkflowCompensationAction,
    payload: parsePayload(row.payload),
    status: row.status as WorkflowCompensationStatus,
    attempts: Number(row.attempts ?? 0),
    maxAttempts: Number(row.max_attempts ?? DEFAULT_MAX_ATTEMPTS),
    nextAttemptAt:
      row.next_attempt_at === null || row.next_attempt_at === undefined
        ? null
        : toIso(row.next_attempt_at),
    createdAt: toIso(row.created_at),
    processedAt:
      row.processed_at === null || row.processed_at === undefined
        ? null
        : toIso(row.processed_at),
    lastError: (row.last_error as string | null) ?? null,
    tenantId: (row.tenant_id as string | undefined) ?? 'default',
  };
}

function retryDelaySeconds(attempts: number): number {
  return Math.min(RETRY_BASE_SECONDS * Math.max(attempts, 1), MAX_RETRY_SECONDS);
}

export interface WorkflowCompensationStore {
  enqueue(
    input: NewWorkflowCompensation,
    client?: Queryable,
  ): Promise<WorkflowCompensation>;
  listDuePending(limit: number): Promise<WorkflowCompensation[]>;
  markProcessed(id: number): Promise<boolean>;
  markFailed(id: number, error: string): Promise<'retry' | 'dead-letter'>;
}

export class InMemoryWorkflowCompensationStore
  implements WorkflowCompensationStore
{
  private nextId = 1;
  private readonly records = new Map<number, WorkflowCompensation>();

  async enqueue(
    input: NewWorkflowCompensation,
  ): Promise<WorkflowCompensation> {
    const record: WorkflowCompensation = {
      id: this.nextId++,
      action: input.action,
      payload: { ...input.payload },
      status: 'pending',
      attempts: 0,
      maxAttempts: input.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
      nextAttemptAt: null,
      createdAt: new Date().toISOString(),
      processedAt: null,
      lastError: null,
      tenantId: input.payload.caller.tenantId ?? 'default',
    };
    this.records.set(record.id, record);
    return { ...record, payload: { ...record.payload } };
  }

  async listDuePending(limit: number): Promise<WorkflowCompensation[]> {
    const now = Date.now();
    return [...this.records.values()]
      .filter(
        (record) =>
          record.status === 'pending' &&
          (record.nextAttemptAt === null ||
            Date.parse(record.nextAttemptAt) <= now),
      )
      .sort((a, b) => a.id - b.id)
      .slice(0, limit)
      .map((record) => ({ ...record, payload: { ...record.payload } }));
  }

  async markProcessed(id: number): Promise<boolean> {
    const record = this.records.get(id);
    if (!record || record.status !== 'pending') {
      return false;
    }
    record.status = 'processed';
    record.attempts += 1;
    record.processedAt = new Date().toISOString();
    record.nextAttemptAt = null;
    record.lastError = null;
    return true;
  }

  async markFailed(
    id: number,
    error: string,
  ): Promise<'retry' | 'dead-letter'> {
    const record = this.records.get(id);
    if (!record || record.status !== 'pending') {
      return 'dead-letter';
    }
    record.attempts += 1;
    record.lastError = error;
    if (record.attempts >= record.maxAttempts) {
      record.status = 'dead';
      record.nextAttemptAt = null;
      return 'dead-letter';
    }
    record.nextAttemptAt = new Date(
      Date.now() + retryDelaySeconds(record.attempts) * 1000,
    ).toISOString();
    return 'retry';
  }
}

export class PostgresWorkflowCompensationStore
  implements WorkflowCompensationStore
{
  constructor(private readonly db: Transactional) {}

  async enqueue(
    input: NewWorkflowCompensation,
    client?: Queryable,
  ): Promise<WorkflowCompensation> {
    const runner = client ?? this.db;
    const result = await runner.query(
      `INSERT INTO oms.workflow_compensations
         (action, payload, max_attempts, tenant_id)
       VALUES ($1, $2, $3, $4)
       RETURNING id, action, payload, status, attempts, max_attempts,
                 next_attempt_at, created_at, processed_at, last_error,
                 tenant_id`,
      [
        input.action,
        JSON.stringify(input.payload),
        input.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
        input.payload.caller.tenantId ?? 'default',
      ],
    );
    return mapRow(result.rows[0] as Record<string, unknown>);
  }

  async listDuePending(limit: number): Promise<WorkflowCompensation[]> {
    const result = await this.db.query(
      `SELECT id, action, payload, status, attempts, max_attempts,
              next_attempt_at, created_at, processed_at, last_error,
              tenant_id
         FROM oms.workflow_compensations
        WHERE status = 'pending'
          AND (next_attempt_at IS NULL OR next_attempt_at <= now())
        ORDER BY id
        LIMIT $1`,
      [limit],
    );
    return (result.rows as Array<Record<string, unknown>>).map(mapRow);
  }

  async markProcessed(id: number): Promise<boolean> {
    const result = await this.db.query(
      `UPDATE oms.workflow_compensations
          SET status = 'processed', attempts = attempts + 1,
              processed_at = now(), next_attempt_at = NULL, last_error = NULL
        WHERE id = $1 AND status = 'pending'`,
      [id],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async markFailed(
    id: number,
    error: string,
  ): Promise<'retry' | 'dead-letter'> {
    const result = await this.db.query(
      `UPDATE oms.workflow_compensations
          SET attempts = attempts + 1,
              last_error = $2,
              status = CASE
                WHEN attempts + 1 >= max_attempts THEN 'dead'
                ELSE 'pending'
              END,
              next_attempt_at = CASE
                WHEN attempts + 1 >= max_attempts THEN NULL
                ELSE now() + make_interval(
                  secs => LEAST(
                    ${RETRY_BASE_SECONDS} * (attempts + 1),
                    ${MAX_RETRY_SECONDS}
                  )
                )
              END
        WHERE id = $1 AND status = 'pending'
        RETURNING status`,
      [id, error],
    );
    const status = (result.rows[0] as { status?: string } | undefined)?.status;
    return status === 'pending' ? 'retry' : 'dead-letter';
  }
}
