// SPDX-License-Identifier: Apache-2.0
import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.types';
import {
  WORKFLOW_INSTANCE_ROLES,
  WORKFLOW_READ_ROLES,
} from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import { BpmnRuntimeService } from './bpmn-runtime.service';
import type { BpmnRuntimeInstance } from './bpmn-runtime.types';

@Controller('workflow/bpmn/runtime/instances')
@Roles(...WORKFLOW_READ_ROLES)
export class BpmnRuntimeController {
  constructor(private readonly runtime: BpmnRuntimeService) {}

  @Post()
  @Roles(...WORKFLOW_INSTANCE_ROLES)
  start(
    @Body()
    body: {
      definitionId?: string;
      version?: string;
      businessKey?: string;
      variables?: Record<string, unknown>;
    },
    @Req() req: AuthenticatedRequest,
  ): Promise<BpmnRuntimeInstance> {
    return this.runtime.start(
      {
        definitionId: body?.definitionId ?? '',
        ...(body?.version ? { version: body.version } : {}),
        businessKey: body?.businessKey ?? '',
        ...(body?.variables ? { variables: body.variables } : {}),
      },
      req.user,
    );
  }

  @Get(':id')
  get(@Param('id') id: string): Promise<BpmnRuntimeInstance> {
    return this.runtime.get(id);
  }

  @Post(':id/tasks/:taskId/complete')
  @Roles(...WORKFLOW_INSTANCE_ROLES)
  complete(
    @Param('id') id: string,
    @Param('taskId') taskId: string,
    @Body() body: { variables?: Record<string, unknown> },
  ): Promise<BpmnRuntimeInstance> {
    return this.runtime.completeTask(id, taskId, body?.variables);
  }
}
