// SPDX-License-Identifier: Apache-2.0
export const FORM_FIELD_TYPES = [
  'text',
  'textarea',
  'number',
  'date',
  'select',
  'checkbox',
] as const;

export type FormFieldType = (typeof FORM_FIELD_TYPES)[number];

export interface FormField {
  id: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  placeholder?: string;
  options?: string[];
}

export type FormStatus = 'draft' | 'published';

export interface FormDefinition {
  id: string;
  name: string;
  description: string;
  version: number;
  status: FormStatus;
  fields: FormField[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type FormValue = string | number | boolean | null;

export interface FormSubmission {
  id: string;
  formId: string;
  formVersion: number;
  data: Record<string, FormValue>;
  submittedBy: string;
  status: 'submitted';
  createdAt: string;
}

export interface CreateFormInput {
  name: string;
  description?: string;
  fields: FormField[];
}

export interface FormStore {
  saveDefinition(form: FormDefinition): Promise<void>;
  findDefinition(id: string): Promise<FormDefinition | null>;
  listDefinitions(): Promise<FormDefinition[]>;
  saveSubmission(submission: FormSubmission): Promise<void>;
  listSubmissions(formId: string): Promise<FormSubmission[]>;
}
