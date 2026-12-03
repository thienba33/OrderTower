// SPDX-License-Identifier: Apache-2.0
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.types';
import {
  WORKFLOW_DEPLOY_ROLES,
  WORKFLOW_READ_ROLES,
} from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import { BpmnService } from './bpmn.service';
import { WorkflowService } from './workflow.service';
import type {
  TransitionCheck,
  WorkflowDefinition,
} from './workflow.types';

interface TransitionCheckBody {
  definitionId?: unknown;
  from?: unknown;
  to?: unknown;
}

@Controller('workflow')
@Roles(...WORKFLOW_READ_ROLES)
export class WorkflowController {
  constructor(
    private readonly workflow: WorkflowService,
    private readonly bpmn: BpmnService,
  ) {}

  @Get('definitions')
  listDefinitions(): WorkflowDefinition[] {
    return this.workflow.listDefinitions();
  }

  @Get('definitions/:definitionId/versions/:version/bpmn')
  @Header('content-type', 'application/xml; charset=utf-8')
  bpmnXml(
    @Param('definitionId') definitionId: string,
    @Param('version') version: string,
  ): string {
    return this.bpmn.toXml(this.workflow.getDefinition(definitionId, version));
  }

  @Post('definitions/bpmn/preview')
  @Roles(...WORKFLOW_DEPLOY_ROLES)
  previewBpmn(@Body() body: { xml?: string }): WorkflowDefinition {
    return this.bpmn.fromXml(body?.xml ?? '');
  }

  @Get('definition')
  getDefinition(
    @Query('definitionId') definitionId?: string,
  ): WorkflowDefinition {
    return this.workflow.getDefinition(definitionId ?? 'order-flow');
  }

  // Kiểm tra theo vai của người gọi (lấy từ token), không nhận vai từ body.
  @Post('transitions/check')
  checkTransition(
    @Body() body: TransitionCheckBody,
    @Req() req: AuthenticatedRequest,
  ): TransitionCheck {
    if (
      body.definitionId !== undefined &&
      typeof body.definitionId !== 'string'
    ) {
      throw new BadRequestException(
        'definitionId phải là dạng chuỗi khi có.',
      );
    }
    if (typeof body.from !== 'string' || body.from.trim() === '') {
      throw new BadRequestException('from là bắt buộc, dạng chuỗi.');
    }
    if (typeof body.to !== 'string' || body.to.trim() === '') {
      throw new BadRequestException('to là bắt buộc, dạng chuỗi.');
    }
    return this.workflow.canTransition(
      body.definitionId ?? 'order-flow',
      body.from,
      body.to,
      req.user.roles,
    );
  }
}
