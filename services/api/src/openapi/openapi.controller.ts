// SPDX-License-Identifier: Apache-2.0
import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/public.decorator';
import { buildCoreOpenApi } from './core.openapi';

// Spec công khai, chỉ mô tả contract endpoint; không trả dữ liệu nghiệp vụ.
@Controller()
export class OpenApiController {
  @Public()
  @Get('openapi.json')
  spec(): Record<string, unknown> {
    return buildCoreOpenApi();
  }
}
