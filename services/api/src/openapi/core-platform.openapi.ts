// SPDX-License-Identifier: Apache-2.0
import { buildCoreOpenApi } from './core.openapi';

// Các path thuộc Tier 1. OMS path (/orders, /inventory, /shipments, ...)
// không nằm trong spec này.
const CORE_PREFIXES = [
  '/openapi.json',
  '/health',
  '/audit',
  '/approvals',
  '/files',
  '/notifications',
  '/workflow',
  '/metrics',
];

const WORKFLOW_PATHS: Record<string, Record<string, unknown>> = {
  '/workflow/definitions': {
    get: {
      tags: ['Workflow'],
      operationId: 'listWorkflowDefinitions',
      summary: 'Danh sách định nghĩa workflow',
      responses: { '200': { description: 'OK' } },
    },
  },
  '/workflow/definition': {
    get: {
      tags: ['Workflow'],
      operationId: 'getWorkflowDefinition',
      summary: 'Chi tiết định nghĩa workflow',
      parameters: [{ name: 'definitionId', in: 'query', schema: { type: 'string' } }],
      responses: { '200': { description: 'OK' } },
    },
  },
  '/workflow/instances': {
    get: {
      tags: ['Workflow'],
      operationId: 'listWorkflowInstances',
      summary: 'Danh sách instance workflow',
      responses: { '200': { description: 'OK' } },
    },
    post: {
      tags: ['Workflow'],
      operationId: 'startWorkflowInstance',
      summary: 'Khởi tạo instance workflow',
      responses: { '200': { description: 'OK' } },
    },
  },
  '/workflow/instances/{id}/transitions': {
    post: {
      tags: ['Workflow'],
      operationId: 'transitionWorkflowInstance',
      summary: 'Chuyển trạng thái instance workflow',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { '200': { description: 'OK' } },
    },
  },
  '/workflow/tasks': {
    get: {
      tags: ['Workflow'],
      operationId: 'listWorkflowTasks',
      summary: 'Task inbox theo vai',
      responses: { '200': { description: 'OK' } },
    },
  },
};

export function buildCorePlatformOpenApi(): Record<string, unknown> {
  const spec = buildCoreOpenApi();
  const paths = spec.paths as Record<string, Record<string, unknown>>;
  const filtered = Object.fromEntries(
    Object.entries(paths).filter(([path]) =>
      CORE_PREFIXES.some(
        (prefix) => path === prefix || path.startsWith(`${prefix}/`),
      ),
    ),
  );
  return {
    ...spec,
    info: {
      ...(spec.info as Record<string, unknown>),
      title: 'OrderTower Core Platform API',
      description:
        'Tier 1 — DX-OS Open-Core headless. Chỉ mô tả identity, workflow, approval, audit, file, notification và health; không chứa nghiệp vụ OMS. Xác thực bằng Bearer JWT Keycloak.',
    },
    paths: { ...filtered, ...WORKFLOW_PATHS },
  };
}
