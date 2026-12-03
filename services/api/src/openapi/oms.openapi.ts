// SPDX-License-Identifier: Apache-2.0
import { buildCoreOpenApi } from './core.openapi';

// OpenAPI Tier 3: spec legacy đầy đủ + path catalog/quality.
export function buildOmsOpenApi(): Record<string, unknown> {
  const spec = buildCoreOpenApi();
  return {
    ...spec,
    info: {
      ...(spec.info as Record<string, unknown>),
      title: 'OrderTower OMS API',
      description:
        'Tier 3 - nghiệp vụ đơn hàng, kho, giao nhận, hoàn hàng, CSKH; kèm catalog/quality Tier 2 D. Dùng core API cho audit/file/approval/notification.',
    },
    paths: {
      ...(spec.paths as Record<string, unknown>),
      '/my-work': {
        get: {
          tags: ['Workspace'],
          operationId: 'getMyWork',
          summary: 'Inbox hợp nhất theo vai',
          responses: { '200': { description: 'OK' } },
        },
      },
      '/catalog/tables': {
        get: {
          tags: ['Catalog'],
          operationId: 'listCatalogTables',
          summary: 'Catalog bảng dữ liệu',
          responses: { '200': { description: 'OK' } },
        },
      },
      '/catalog/quality': {
        get: {
          tags: ['Catalog'],
          operationId: 'getDataQuality',
          summary: 'Báo cáo chất lượng dữ liệu',
          responses: { '200': { description: 'OK' } },
        },
      },
    },
    tags: [
      ...(spec.tags as unknown[]),
      { name: 'Catalog' },
      { name: 'Workspace' },
    ],
  };
}
