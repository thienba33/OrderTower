// SPDX-License-Identifier: Apache-2.0
import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/public.decorator';
import { buildCorePlatformOpenApi } from './core-platform.openapi';

// Spec của Tier 1, public để ứng dụng Tier 2/3 và giám khảo khám phá contract.
@Controller()
export class CoreOpenApiController {
  @Public()
  @Get('openapi.json')
  spec(): Record<string, unknown> {
    return buildCorePlatformOpenApi();
  }
}
