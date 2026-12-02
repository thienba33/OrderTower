// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import { FORM_STORE } from './form.store';
import type { FormStore } from './form.types';
import {
  FORM_FIELD_TYPES,
  type CreateFormInput,
  type FormDefinition,
  type FormField,
  type FormFieldType,
  type FormSubmission,
  type FormValue,
} from './form.types';

const MAX_FIELDS = 50;

function text(value: unknown, label: string, max = 500): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BadRequestException(`${label} là bắt buộc.`);
  }
  const trimmed = value.trim();
  if (trimmed.length > max) {
    throw new BadRequestException(`${label} tối đa ${max} ký tự.`);
  }
  return trimmed;
}

function normalizeField(raw: unknown, index: number): FormField {
  if (!raw || typeof raw !== 'object') {
    throw new BadRequestException(`Field #${index + 1} không hợp lệ.`);
  }
  const value = raw as Record<string, unknown>;
  const id = text(value.id, `Mã field #${index + 1}`, 60);
  const label = text(value.label, `Nhãn field #${index + 1}`, 120);
  const type = value.type as FormFieldType;
  if (!FORM_FIELD_TYPES.includes(type)) {
    throw new BadRequestException(`Loại field ${String(value.type)} không hợp lệ.`);
  }
  const options = Array.isArray(value.options)
    ? value.options
        .filter((option): option is string => typeof option === 'string')
        .map((option) => option.trim())
        .filter((option) => option !== '')
    : undefined;
  if (type === 'select' && (!options || options.length === 0)) {
    throw new BadRequestException(`Field ${id} kiểu select cần options.`);
  }
  return {
    id,
    label,
    type,
    required: value.required === true,
    ...(typeof value.placeholder === 'string' && value.placeholder.trim() !== ''
      ? { placeholder: value.placeholder.trim() }
      : {}),
    ...(options && options.length > 0 ? { options } : {}),
  };
}

function normalizeInput(input: CreateFormInput): {
  name: string;
  description: string;
  fields: FormField[];
} {
  const name = text(input?.name, 'Tên form', 120);
  const description =
    typeof input?.description === 'string' ? input.description.trim() : '';
  if (!Array.isArray(input?.fields) || input.fields.length === 0) {
    throw new BadRequestException('Form cần ít nhất một field.');
  }
  if (input.fields.length > MAX_FIELDS) {
    throw new BadRequestException(`Form tối đa ${MAX_FIELDS} field.`);
  }
  const fields = input.fields.map(normalizeField);
  const ids = new Set(fields.map((field) => field.id));
  if (ids.size !== fields.length) {
    throw new BadRequestException('Mã field phải duy nhất.');
  }
  return { name, description, fields };
}

@Injectable()
export class FormService {
  constructor(
    @Inject(FORM_STORE) private readonly store: FormStore,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async list(): Promise<FormDefinition[]> {
    return this.store.listDefinitions();
  }

  async get(id: string): Promise<FormDefinition> {
    const form = await this.store.findDefinition(id);
    if (!form) {
      throw new NotFoundException(`Không tìm thấy form ${id}.`);
    }
    return form;
  }

  async create(input: CreateFormInput, caller: Caller): Promise<FormDefinition> {
    const normalized = normalizeInput(input);
    const now = new Date().toISOString();
    const form: FormDefinition = {
      id: `FORM-${randomUUID().slice(0, 8).toUpperCase()}`,
      ...normalized,
      version: 1,
      status: 'draft',
      createdBy: caller.username,
      createdAt: now,
      updatedAt: now,
    };
    await this.store.saveDefinition(form);
    await this.audit?.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'form.created',
      orderId: form.id,
      from: null,
      to: 'draft',
      detail: `${form.name} (${form.fields.length} field)`,
    });
    return form;
  }

  async update(
    id: string,
    input: CreateFormInput,
    caller: Caller,
  ): Promise<FormDefinition> {
    const existing = await this.get(id);
    const normalized = normalizeInput(input);
    const updated: FormDefinition = {
      ...existing,
      ...normalized,
      version: existing.version + 1,
      status: 'draft',
      updatedAt: new Date().toISOString(),
    };
    await this.store.saveDefinition(updated);
    await this.audit?.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'form.updated',
      orderId: id,
      from: existing.status,
      to: 'draft',
      detail: `v${updated.version}`,
    });
    return updated;
  }

  async publish(id: string, caller: Caller): Promise<FormDefinition> {
    const existing = await this.get(id);
    if (existing.status === 'published') {
      return existing;
    }
    const updated: FormDefinition = {
      ...existing,
      status: 'published',
      updatedAt: new Date().toISOString(),
    };
    await this.store.saveDefinition(updated);
    await this.audit?.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'form.published',
      orderId: id,
      from: existing.status,
      to: 'published',
      detail: `${existing.name} v${existing.version}`,
    });
    return updated;
  }

  async submit(
    id: string,
    data: Record<string, unknown>,
    caller: Caller,
  ): Promise<FormSubmission> {
    const form = await this.get(id);
    if (form.status !== 'published') {
      throw new BadRequestException(`Form ${id} chưa publish.`);
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new BadRequestException('Dữ liệu form không hợp lệ.');
    }
    const normalized: Record<string, FormValue> = {};
    for (const field of form.fields) {
      const value = data[field.id];
      if (
        field.required &&
        (value === undefined || value === null || value === '')
      ) {
        throw new BadRequestException(`Thiếu field bắt buộc: ${field.label}.`);
      }
      if (value === undefined || value === null || value === '') {
        normalized[field.id] = null;
        continue;
      }
      if (field.type === 'number') {
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          throw new BadRequestException(`${field.label} phải là số.`);
        }
        normalized[field.id] = value;
      } else if (field.type === 'checkbox') {
        if (typeof value !== 'boolean') {
          throw new BadRequestException(`${field.label} phải là boolean.`);
        }
        normalized[field.id] = value;
      } else {
        if (typeof value !== 'string') {
          throw new BadRequestException(`${field.label} phải là chuỗi.`);
        }
        if (field.type === 'select' && !field.options?.includes(value)) {
          throw new BadRequestException(`${field.label} không nằm trong options.`);
        }
        normalized[field.id] = value;
      }
    }
    const submission: FormSubmission = {
      id: `SUB-${randomUUID().slice(0, 8).toUpperCase()}`,
      formId: form.id,
      formVersion: form.version,
      data: normalized,
      submittedBy: caller.username,
      status: 'submitted',
      createdAt: new Date().toISOString(),
    };
    await this.store.saveSubmission(submission);
    await this.audit?.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'form.submitted',
      orderId: form.id,
      from: null,
      to: 'submitted',
      detail: submission.id,
    });
    return submission;
  }

  async listSubmissions(id: string): Promise<FormSubmission[]> {
    await this.get(id);
    return this.store.listSubmissions(id);
  }
}
