// SPDX-License-Identifier: Apache-2.0
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { WORKFLOW_READ_ROLES } from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import { WorkflowDelegationService } from './task-delegation.service';
import type { WorkflowTaskDelegation } from './task-delegation.types';
import { WorkflowTaskService } from './task.service';
import type { WorkflowTask } from './task.types';

@Controller('workflow/tasks')
@Roles(...WORKFLOW_READ_ROLES)
export class WorkflowTaskController {
  constructor(
    private readonly tasks: WorkflowTaskService,
    private readonly delegations: WorkflowDelegationService,
  ) {}

  @Get('delegations')
  listDelegations(
    @Req() req: AuthenticatedRequest,
  ): Promise<WorkflowTaskDelegation[]> {
    return this.delegations.listMine(req.user);
  }

  @Post(':instanceId/delegate')
  delegate(
    @Param('instanceId') instanceId: string,
    @Body() body: { toUsername?: string; reason?: string },
    @Req() req: AuthenticatedRequest,
  ): Promise<WorkflowTaskDelegation> {
    return this.delegations.delegate(
      instanceId,
      body?.toUsername ?? '',
      body?.reason,
      req.user,
    );
  }

  @Delete('delegations/:id')
  revoke(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<WorkflowTaskDelegation> {
    return this.delegations.revoke(Number(id), req.user);
  }

  @Get()
  list(
    @Req() req: AuthenticatedRequest,
    @Query('definitionId') definitionId?: string,
    @Query('businessKey') businessKey?: string,
    @Query('overdue') overdue?: string,
    @Query('limit') limit?: string,
  ): Promise<WorkflowTask[]> {
    return this.tasks.list(req.user, {
      ...(definitionId ? { definitionId } : {}),
      ...(businessKey ? { businessKey } : {}),
      ...(overdue === 'true' ? { overdue: true } : {}),
      ...(limit !== undefined
        ? { limit: Number.parseInt(limit, 10) }
        : {}),
    });
  }
}
