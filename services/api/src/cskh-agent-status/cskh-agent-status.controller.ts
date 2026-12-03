// SPDX-License-Identifier: Apache-2.0
import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { BUSINESS_ROLE } from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import { CskhAgentStatusService } from './cskh-agent-status.service';
import type {
  CskhAgentStatus,
  CskhAgentStatusValue,
} from './cskh-agent-status.types';

@Controller('cskh-agent-status')
@Roles(BUSINESS_ROLE.CUSTOMER_SERVICE)
export class CskhAgentStatusController {
  constructor(private readonly statuses: CskhAgentStatusService) {}

  // Trạng thái nhận cuộc gọi của chính người gọi; chưa có dòng thì
  // 'Sẵn sàng'.
  @Get()
  getOwn(
    @Req() req: AuthenticatedRequest,
  ): Promise<{ username: string; status: CskhAgentStatusValue }> {
    return this.statuses.getOwn(req.user);
  }

  // Đổi trạng thái nhận cuộc gọi của chính mình.
  @Post()
  setOwn(
    @Body() body: { status: unknown },
    @Req() req: AuthenticatedRequest,
  ): Promise<CskhAgentStatus> {
    return this.statuses.setOwnStatus(req.user, body?.status);
  }
}
