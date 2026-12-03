// SPDX-License-Identifier: Apache-2.0
import { Injectable } from '@nestjs/common';
import type { Transactional } from '../db/db.types';
import type {
  BpmnRuntimeRecord,
  BpmnRuntimeStatus,
  BpmnRuntimeTask,
  NewBpmnRuntimeInstance,
} from './bpmn-runtime.types';

export const BPMN_RUNTIME_STORE = 'BPMN_RUNTIME_STORE';

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function parseJson<T>(value: unknown): T {
  return typeof value === 'string' ? (JSON.parse(value) as T) : (value as T);
}

function mapRow(row: Record<string, unknown>): BpmnRuntimeRecord {
  return {
    id: row.id as string,
    definitionId: row.definition_id as string,
    version: row.version as string,
    businessKey: row.business_key as string,
    status: row.status as BpmnRuntimeStatus,
    state: parseJson<unknown>(row.state),
    tasks: parseJson<BpmnRuntimeTask[]>(row.tasks ?? []),
    createdBy: row.created_by as string,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export interface BpmnRuntimeStore {
  save(input: NewBpmnRuntimeInstance): Promise<BpmnRuntimeRecord>;
  findById(id: string): Promise<BpmnRuntimeRecord | null>;
  update(
    id: string,
    state: unknown,
    tasks: BpmnRuntimeTask[],
    status: BpmnRuntimeStatus,
  ): Promise<BpmnRuntimeRecord>;
}

export class InMemoryBpmnRuntimeStore implements BpmnRuntimeStore {
  private readonly records = new Map<string, BpmnRuntimeRecord>();

  async save(input: NewBpmnRuntimeInstance): Promise<BpmnRuntimeRecord> {
    const now = new Date().toISOString();
    const record: BpmnRuntimeRecord = {
      ...input,
      createdAt: now,
      updatedAt: now,
    };
    this.records.set(record.id, JSON.parse(JSON.stringify(record)));
    return JSON.parse(JSON.stringify(record)) as BpmnRuntimeRecord;
  }

  async findById(id: string): Promise<BpmnRuntimeRecord | null> {
    const found = this.records.get(id);
    return found
      ? (JSON.parse(JSON.stringify(found)) as BpmnRuntimeRecord)
      : null;
  }

  async update(
    id: string,
    state: unknown,
    tasks: BpmnRuntimeTask[],
    status: BpmnRuntimeStatus,
  ): Promise<BpmnRuntimeRecord> {
    const found = this.records.get(id);
    if (!found) {
      throw new Error(`Không tìm thấy runtime ${id}.`);
    }
    found.state = JSON.parse(JSON.stringify(state));
    found.tasks = JSON.parse(JSON.stringify(tasks));
    found.status = status;
    found.updatedAt = new Date().toISOString();
    return JSON.parse(JSON.stringify(found)) as BpmnRuntimeRecord;
  }
}

@Injectable()
export class PostgresBpmnRuntimeStore implements BpmnRuntimeStore {
  constructor(private readonly db: Transactional) {}

  async save(input: NewBpmnRuntimeInstance): Promise<BpmnRuntimeRecord> {
    const result = await this.db.query(
      `INSERT INTO bpmn_runtime_instances
         (id, definition_id, version, business_key, status, state, tasks,
          created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, definition_id, version, business_key, status, state,
                 tasks, created_by, created_at, updated_at`,
      [
        input.id,
        input.definitionId,
        input.version,
        input.businessKey,
        input.status,
        JSON.stringify(input.state),
        JSON.stringify(input.tasks),
        input.createdBy,
      ],
    );
    return mapRow(result.rows[0] as Record<string, unknown>);
  }

  async findById(id: string): Promise<BpmnRuntimeRecord | null> {
    const result = await this.db.query(
      `SELECT id, definition_id, version, business_key, status, state, tasks,
              created_by, created_at, updated_at
         FROM bpmn_runtime_instances WHERE id = $1`,
      [id],
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;
    return row ? mapRow(row) : null;
  }

  async update(
    id: string,
    state: unknown,
    tasks: BpmnRuntimeTask[],
    status: BpmnRuntimeStatus,
  ): Promise<BpmnRuntimeRecord> {
    const result = await this.db.query(
      `UPDATE bpmn_runtime_instances
          SET state = $2, tasks = $3, status = $4, updated_at = now()
        WHERE id = $1
        RETURNING id, definition_id, version, business_key, status, state,
                  tasks, created_by, created_at, updated_at`,
      [id, JSON.stringify(state), JSON.stringify(tasks), status],
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;
    if (!row) {
      throw new Error(`Không tìm thấy runtime ${id}.`);
    }
    return mapRow(row);
  }
}
