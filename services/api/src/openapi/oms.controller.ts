// SPDX-License-Identifier: Apache-2.0
import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/public.decorator';
import { buildCoreOpenApi } from './core.openapi';

// Spec Tier 3 — OMS. Giữ public để tiện kiểm tra contract; route này đi
// qua APISIX/WAF và có thể đổi sang yêu cầu token nếu cần.
@Controller('oms')
export class OmsOpenApiController {
  @Public()
  @Get('openapi.json')
  spec(): Record<string, unknown> {
    const spec = buildCoreOpenApi();
    return {
      ...spec,
      info: {
        ...(spec.info as Record<string, unknown>),
        title: 'OrderTower OMS API',
        description:
          'Tier 3 — nghiệp vụ đơn hàng, kho, giao nhận, hoàn hàng, CSKH; kèm catalog/quality Tier 2 D. Dùng core API cho audit/file/approval/notification.',
      },
      paths: {
        ...(spec.paths as Record<string, unknown>),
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
      tags: [...(spec.tags as unknown[]), { name: 'Catalog' }],
    };
  }
}
