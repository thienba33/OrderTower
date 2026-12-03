// SPDX-License-Identifier: Apache-2.0
import { Controller, Get, Req } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { INTERNAL_ROLES } from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import { MyWorkService } from './my-work.service';
import type { MyWorkResponse } from './my-work.types';

@Controller('my-work')
@Roles(...INTERNAL_ROLES)
export class MyWorkController {
  constructor(private readonly myWork: MyWorkService) {}

  @Get()
  list(@Req() req: AuthenticatedRequest): Promise<MyWorkResponse> {
    return this.myWork.list(req.user);
  }
}
