// SPDX-License-Identifier: Apache-2.0
import { Injectable } from '@nestjs/common';
import type { Transactional } from '../db/db.types';
import type {
  FormDefinition,
  FormField,
  FormStatus,
  FormStore,
  FormSubmission,
  FormValue,
} from './form.types';

export const FORM_STORE = 'FORM_STORE';

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function parseFields(value: unknown): FormField[] {
  if (Array.isArray(value)) {
    return value as FormField[];
  }
  if (typeof value === 'string') {
    return JSON.parse(value) as FormField[];
  }
  return [];
}

function parseData(value: unknown): Record<string, FormValue> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, FormValue>;
  }
  if (typeof value === 'string') {
    return JSON.parse(value) as Record<string, FormValue>;
  }
  return {};
}

function mapDefinition(row: Record<string, unknown>): FormDefinition {
  return {
    id: row.id as string,
    name: row.name as string,
    description: (row.description as string) ?? '',
    version: Number(row.version ?? 1),
    status: row.status as FormStatus,
    fields: parseFields(row.fields),
    createdBy: row.created_by as string,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapSubmission(row: Record<string, unknown>): FormSubmission {
  return {
    id: row.id as string,
    formId: row.form_id as string,
    formVersion: Number(row.form_version ?? 1),
    data: parseData(row.data),
    submittedBy: row.submitted_by as string,
    status: 'submitted',
    createdAt: toIso(row.created_at),
  };
}

@Injectable()
export class InMemoryFormStore implements FormStore {
  private readonly definitions = new Map<string, FormDefinition>();
  private readonly submissions: FormSubmission[] = [];

  async saveDefinition(form: FormDefinition): Promise<void> {
    this.definitions.set(form.id, clone(form));
  }

  async findDefinition(id: string): Promise<FormDefinition | null> {
    const found = this.definitions.get(id);
    return found ? clone(found) : null;
  }

  async listDefinitions(): Promise<FormDefinition[]> {
    return [...this.definitions.values()]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(clone);
  }

  async saveSubmission(submission: FormSubmission): Promise<void> {
    this.submissions.push(clone(submission));
  }

  async listSubmissions(formId: string): Promise<FormSubmission[]> {
    return this.submissions
      .filter((item) => item.formId === formId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }
}

export class PostgresFormStore implements FormStore {
  constructor(private readonly db: Transactional) {}

  async saveDefinition(form: FormDefinition): Promise<void> {
    await this.db.query(
      `INSERT INTO form_definitions
         (id, name, description, version, status, fields, created_by,
          created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         description = EXCLUDED.description,
         version = EXCLUDED.version,
         status = EXCLUDED.status,
         fields = EXCLUDED.fields,
         updated_at = EXCLUDED.updated_at`,
      [
        form.id,
        form.name,
        form.description,
        form.version,
        form.status,
        JSON.stringify(form.fields),
        form.createdBy,
        form.createdAt,
        form.updatedAt,
      ],
    );
  }

  async findDefinition(id: string): Promise<FormDefinition | null> {
    const result = await this.db.query(
      `SELECT id, name, description, version, status, fields, created_by,
              created_at, updated_at
         FROM form_definitions WHERE id = $1`,
      [id],
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;
    return row ? mapDefinition(row) : null;
  }

  async listDefinitions(): Promise<FormDefinition[]> {
    const result = await this.db.query(
      `SELECT id, name, description, version, status, fields, created_by,
              created_at, updated_at
         FROM form_definitions ORDER BY updated_at DESC`,
    );
    return (result.rows as Array<Record<string, unknown>>).map(mapDefinition);
  }

  async saveSubmission(submission: FormSubmission): Promise<void> {
    await this.db.query(
      `INSERT INTO form_submissions
         (id, form_id, form_version, data, submitted_by, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        submission.id,
        submission.formId,
        submission.formVersion,
        JSON.stringify(submission.data),
        submission.submittedBy,
        submission.status,
        submission.createdAt,
      ],
    );
  }

  async listSubmissions(formId: string): Promise<FormSubmission[]> {
    const result = await this.db.query(
      `SELECT id, form_id, form_version, data, submitted_by, status, created_at
         FROM form_submissions WHERE form_id = $1 ORDER BY created_at DESC`,
      [formId],
    );
    return (result.rows as Array<Record<string, unknown>>).map(mapSubmission);
  }
}
