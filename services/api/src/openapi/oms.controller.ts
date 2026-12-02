// SPDX-License-Identifier: Apache-2.0
import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/public.decorator';
import { buildOmsOpenApi } from './oms.openapi';

// Spec Tier 3 - OMS. Giữ public để tiện kiểm tra contract; route này đi
// qua APISIX/WAF và có thể đổi sang yêu cầu token nếu cần.
@Controller('oms')
export class OmsOpenApiController {
  @Public()
  @Get('openapi.json')
  spec(): Record<string, unknown> {
    return buildOmsOpenApi();
  }
}
