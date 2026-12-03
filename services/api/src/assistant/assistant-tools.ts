// SPDX-License-Identifier: Apache-2.0

// Tool catalog của assistant được mô tả bằng OpenAPI 3.1
// (assistant-tools.openapi.json). File này chuyển operation -> tool definition
// cho model và validate args theo JSON Schema. OpenAPI chỉ mô tả contract;
// executor trong assistant.service.ts mới là nơi thực thi.

export interface JsonSchema {
  type?: 'object' | 'string' | 'integer' | 'number' | 'boolean' | 'array';
  properties?: Record<string, JsonSchema>;
  required?: string[];
  enum?: Array<string | number | boolean>;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  additionalProperties?: boolean;
  items?: JsonSchema;
}

export const ASSISTANT_TOOL_NAMES = [
  'get_order_detail',
  'get_order_timeline',
  'get_shipments',
  'search_orders',
  'propose_restock',
  'propose_order_cancel',
  'get_order_stats',
  'list_drivers',
  'list_vehicles',
  'search_inventory',
  'get_fleet_summary',
  'get_overdue_tasks',
  'get_pending_approvals',
  'get_low_stock',
  'get_archive_summary',
] as const;

export type AssistantToolName = (typeof ASSISTANT_TOOL_NAMES)[number];

export interface AssistantToolDefinition {
  name: AssistantToolName;
  description: string;
  inputSchema: JsonSchema;
}

interface OpenApiOperation {
  operationId?: unknown;
  summary?: unknown;
  description?: unknown;
  requestBody?: {
    content?: {
      'application/json'?: {
        schema?: JsonSchema;
      };
    };
  };
}

interface OpenApiDocument {
  openapi?: unknown;
  info?: { version?: unknown };
  paths?: Record<string, { post?: OpenApiOperation }>;
}

type ToolArgsValidation =
  | { ok: true; args: Record<string, unknown> }
  | { ok: false; error: string };

// eslint-disable-next-line @typescript-eslint/no-var-requires
const document = require('./assistant-tools.openapi.json') as OpenApiDocument;

export const ASSISTANT_TOOL_VERSION =
  typeof document.info?.version === 'string'
    ? document.info.version
    : 'unknown';

function buildTools(): Record<AssistantToolName, AssistantToolDefinition> {
  const fromSpec = new Map<string, AssistantToolDefinition>();
  for (const entry of Object.values(document.paths ?? {})) {
    const operation = entry.post;
    const operationId = operation?.operationId;
    if (typeof operationId !== 'string' || operationId.trim() === '') {
      throw new Error('OpenAPI assistant-tools thiếu operationId.');
    }
    if (fromSpec.has(operationId)) {
      throw new Error(
        `OpenAPI assistant-tools trùng operationId ${operationId}.`,
      );
    }
    const description = operation?.description ?? operation?.summary;
    fromSpec.set(operationId, {
      name: operationId as AssistantToolName,
      description:
        typeof description === 'string' && description.trim() !== ''
          ? description.trim()
          : operationId,
      inputSchema: operation?.requestBody?.content?.['application/json']
        ?.schema ?? {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
    });
  }

  for (const name of ASSISTANT_TOOL_NAMES) {
    if (!fromSpec.has(name)) {
      throw new Error(`OpenAPI assistant-tools thiếu tool ${name}.`);
    }
  }
  for (const name of fromSpec.keys()) {
    if (!(ASSISTANT_TOOL_NAMES as readonly string[]).includes(name)) {
      throw new Error(`OpenAPI assistant-tools có tool lạ ${name}.`);
    }
  }

  const tools = {} as Record<AssistantToolName, AssistantToolDefinition>;
  for (const name of ASSISTANT_TOOL_NAMES) {
    tools[name] = fromSpec.get(name) as AssistantToolDefinition;
  }
  return tools;
}

export const ASSISTANT_TOOLS = buildTools();

export function isAssistantToolName(
  value: string,
): value is AssistantToolName {
  return (ASSISTANT_TOOL_NAMES as readonly string[]).includes(value);
}

function formatArgs(schema: JsonSchema): string {
  const properties = Object.entries(schema.properties ?? {});
  if (properties.length === 0) {
    return '{}';
  }
  const required = new Set(schema.required ?? []);
  return `{${properties
    .map(([key]) => `${key}${required.has(key) ? '' : '?'}`)
    .join(', ')}}`;
}

export function buildToolCatalog(): string {
  return ASSISTANT_TOOL_NAMES.map((name) => {
    const tool = ASSISTANT_TOOLS[name];
    return `- ${name} ${formatArgs(tool.inputSchema)}: ${tool.description}`;
  }).join('\n');
}

function validateObject(
  value: Record<string, unknown>,
  schema: JsonSchema,
  path: string,
): string | null {
  const properties = schema.properties ?? {};
  for (const key of schema.required ?? []) {
    if (!(key in value)) {
      return `${path}.${key} là bắt buộc.`;
    }
  }
  if (schema.additionalProperties === false) {
    for (const key of Object.keys(value)) {
      if (!(key in properties)) {
        return `${path}.${key} không được phép.`;
      }
    }
  }
  for (const [key, item] of Object.entries(value)) {
    const propertySchema = properties[key];
    if (!propertySchema) {
      continue;
    }
    const error = validateValue(item, propertySchema, `${path}.${key}`);
    if (error) {
      return error;
    }
  }
  return null;
}

function validateValue(
  value: unknown,
  schema: JsonSchema,
  path: string,
): string | null {
  if (value === undefined || value === null) {
    return `${path} không được null.`;
  }
  if (
    schema.enum &&
    !schema.enum.includes(value as string | number | boolean)
  ) {
    return `${path} không hợp lệ.`;
  }
  switch (schema.type) {
    case 'string':
      if (typeof value !== 'string') {
        return `${path} phải là chuỗi.`;
      }
      if (schema.minLength !== undefined && value.length < schema.minLength) {
        return `${path} quá ngắn.`;
      }
      if (schema.maxLength !== undefined && value.length > schema.maxLength) {
        return `${path} quá dài.`;
      }
      if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
        return `${path} sai định dạng.`;
      }
      return null;
    case 'integer':
      if (typeof value !== 'number' || !Number.isInteger(value)) {
        return `${path} phải là số nguyên.`;
      }
      if (schema.minimum !== undefined && value < schema.minimum) {
        return `${path} nhỏ hơn ${schema.minimum}.`;
      }
      if (schema.maximum !== undefined && value > schema.maximum) {
        return `${path} lớn hơn ${schema.maximum}.`;
      }
      return null;
    case 'number':
      if (typeof value !== 'number' || Number.isNaN(value)) {
        return `${path} phải là số.`;
      }
      if (schema.minimum !== undefined && value < schema.minimum) {
        return `${path} nhỏ hơn ${schema.minimum}.`;
      }
      if (schema.maximum !== undefined && value > schema.maximum) {
        return `${path} lớn hơn ${schema.maximum}.`;
      }
      return null;
    case 'boolean':
      return typeof value === 'boolean' ? null : `${path} phải là boolean.`;
    case 'object':
      if (typeof value !== 'object' || Array.isArray(value)) {
        return `${path} phải là object.`;
      }
      return validateObject(value as Record<string, unknown>, schema, path);
    case 'array':
      if (!Array.isArray(value)) {
        return `${path} phải là mảng.`;
      }
      if (schema.items) {
        for (let index = 0; index < value.length; index += 1) {
          const error = validateValue(
            value[index],
            schema.items,
            `${path}[${index}]`,
          );
          if (error) {
            return error;
          }
        }
      }
      return null;
    default:
      return null;
  }
}

export function validateToolArgs(
  tool: AssistantToolName,
  value: unknown,
): ToolArgsValidation {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, error: 'args phải là object.' };
  }
  const args = value as Record<string, unknown>;
  const error = validateObject(
    args,
    ASSISTANT_TOOLS[tool].inputSchema,
    'args',
  );
  return error ? { ok: false, error } : { ok: true, args };
}
