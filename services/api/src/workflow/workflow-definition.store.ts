// SPDX-License-Identifier: Apache-2.0
import { Injectable } from '@nestjs/common';
import type { Transactional } from '../db/db.types';
import type { WorkflowDefinition } from './workflow.types';

export const WORKFLOW_DEFINITION_STORE = 'WORKFLOW_DEFINITION_STORE';

export interface WorkflowDefinitionStore {
  list(): Promise<WorkflowDefinition[]>;
  find(
    definitionId: string,
    version: string,
  ): Promise<WorkflowDefinition | null>;
  // Trả false nếu version đã tồn tại (file hoặc DB); import không ghi đè.
  save(
    definition: WorkflowDefinition,
    source: string,
    createdBy: string,
  ): Promise<boolean>;
}

export class InMemoryWorkflowDefinitionStore
  implements WorkflowDefinitionStore
{
  private readonly definitions = new Map<string, WorkflowDefinition>();

  async list(): Promise<WorkflowDefinition[]> {
    return [...this.definitions.values()].map((definition) =>
      JSON.parse(JSON.stringify(definition)) as WorkflowDefinition,
    );
  }

  async find(
    definitionId: string,
    version: string,
  ): Promise<WorkflowDefinition | null> {
    const found = this.definitions.get(`${definitionId}@${version}`);
    return found
      ? (JSON.parse(JSON.stringify(found)) as WorkflowDefinition)
      : null;
  }

  async save(
    definition: WorkflowDefinition,
    _source: string,
    _createdBy: string,
  ): Promise<boolean> {
    const key = `${definition.definitionId}@${definition.version}`;
    if (this.definitions.has(key)) {
      return false;
    }
    this.definitions.set(
      key,
      JSON.parse(JSON.stringify(definition)) as WorkflowDefinition,
    );
    return true;
  }
}

@Injectable()
export class PostgresWorkflowDefinitionStore
  implements WorkflowDefinitionStore
{
  constructor(private readonly db: Transactional) {}

  async list(): Promise<WorkflowDefinition[]> {
    const result = await this.db.query(
      `SELECT definition_id, version, definition FROM workflow_definitions
        ORDER BY definition_id, created_at`,
    );
    return (result.rows as Array<Record<string, unknown>>).map((row) => {
      const definition =
        typeof row.definition === 'string'
          ? (JSON.parse(row.definition) as WorkflowDefinition)
          : (row.definition as WorkflowDefinition);
      return {
        ...definition,
        definitionId: row.definition_id as string,
        version: row.version as string,
      };
    });
  }

  async find(
    definitionId: string,
    version: string,
  ): Promise<WorkflowDefinition | null> {
    const result = await this.db.query(
      `SELECT definition_id, version, definition FROM workflow_definitions
        WHERE definition_id = $1 AND version = $2`,
      [definitionId, version],
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;
    if (!row) {
      return null;
    }
    const definition =
      typeof row.definition === 'string'
        ? (JSON.parse(row.definition) as WorkflowDefinition)
        : (row.definition as WorkflowDefinition);
    return {
      ...definition,
      definitionId: row.definition_id as string,
      version: row.version as string,
    };
  }

  async save(
    definition: WorkflowDefinition,
    source: string,
    createdBy: string,
  ): Promise<boolean> {
    const result = await this.db.query(
      `INSERT INTO workflow_definitions
         (definition_id, version, definition, source, created_by)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (definition_id, version) DO NOTHING`,
      [
        definition.definitionId,
        definition.version,
        JSON.stringify(definition),
        source,
        createdBy,
      ],
    );
    return (result.rowCount ?? 0) > 0;
  }
}
