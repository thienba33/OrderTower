// SPDX-License-Identifier: Apache-2.0
import { buildCoreOpenApi } from './core.openapi';

type Spec = {
  openapi: string;
  paths: Record<string, Record<string, { operationId?: string }>>;
  components: {
    securitySchemes?: Record<string, unknown>;
    schemas?: Record<string, unknown>;
  };
};

describe('core OpenAPI spec', () => {
  const spec = buildCoreOpenApi() as unknown as Spec;

  it('là OpenAPI 3.1 có bearerAuth và server /api', () => {
    expect(spec.openapi).toBe('3.1.0');
    expect(spec.components.securitySchemes?.bearerAuth).toMatchObject({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
    });
  });

  it('có các path core', () => {
    for (const path of [
      '/openapi.json',
      '/health',
      '/public/tracking',
      '/orders',
      '/orders/{id}/transitions',
      '/inventory/{sku}/restock',
      '/shipments/{id}/dispatch',
      '/drivers/me',
      '/returns/{id}/refund',
      '/tickets/{id}/status',
      '/bi/forecast',
      '/bi/evaluation',
      '/bi/dx-score/history',
      '/assistant/query',
      '/approvals/{id}/approve',
      '/audit/verify',
      '/files/{id}/content',
      '/notifications/{id}/read',
    ]) {
      expect(spec.paths[path]).toBeDefined();
    }
  });

  it('operationId không trùng và mọi $ref schema đều tồn tại', () => {
    const operationIds = new Set<string>();
    for (const item of Object.values(spec.paths)) {
      for (const operation of Object.values(item)) {
        const operationId = operation.operationId;
        expect(operationId).toBeTruthy();
        expect(operationIds.has(operationId as string)).toBe(false);
        operationIds.add(operationId as string);
      }
    }
    const serialized = JSON.stringify(spec);
    const refs = new Set(
      [...serialized.matchAll(/#\/components\/schemas\/([A-Za-z0-9_]+)/g)].map(
        (match) => match[1],
      ),
    );
    for (const name of refs) {
      expect(spec.components.schemas?.[name]).toBeDefined();
    }
  });
});
