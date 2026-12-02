// SPDX-License-Identifier: Apache-2.0
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { Caller } from '../auth/auth.types';
import { InternalTokenGuard } from '../auth/internal-token.guard';
import { Public } from '../auth/public.decorator';
import { WorkflowDefinitionService } from './workflow-definition.service';
import { WorkflowService } from './workflow.service';
import type { WorkflowDefinition } from './workflow.types';

function text(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BadRequestException(`${field} phải là chuỗi không rỗng.`);
  }
  return value.trim();
}

function callerFrom(body: Record<string, unknown>): Caller {
  const roles = body.roles;
  if (!Array.isArray(roles) || roles.some((role) => typeof role !== 'string')) {
    throw new BadRequestException('roles phải là mảng chuỗi.');
  }
  return {
    userId: text(body.userId, 'userId'),
    username: text(body.username, 'username'),
    roles: roles as string[],
    ...(typeof body.tenantId === 'string' ? { tenantId: body.tenantId } : {}),
  };
}

// Endpoint nội bộ core → OMS để đồng bộ definition BPMN đã import và version
// active. Chỉ OMS nhận; core không gọi chính mình.
@Controller('internal/workflow')
@Public()
@UseGuards(InternalTokenGuard)
export class WorkflowDefinitionInternalController {
  constructor(
    private readonly definitions: WorkflowDefinitionService,
    private readonly workflow: WorkflowService,
  ) {}

  private assertOms(): void {
    if (process.env.DB_APP_ROLE !== 'oms') {
      throw new ForbiddenException(
        'Endpoint đồng bộ workflow chỉ dành cho oms-api.',
      );
    }
  }

  @Post('definitions/import')
  async import(
    @Body() body: Record<string, unknown>,
  ): Promise<WorkflowDefinition> {
    this.assertOms();
    const payload = body ?? {};
    const caller = callerFrom(
      (payload.caller ?? {}) as Record<string, unknown>,
    );
    const definition = payload.definition as WorkflowDefinition | undefined;
    if (!definition || typeof definition !== 'object') {
      throw new BadRequestException('definition là bắt buộc.');
    }
    return this.definitions.importDefinition(definition, caller, {
      source: 'bpmn-sync',
      audit: false,
    });
  }

  @Post('definitions/active')
  active(@Body() body: Record<string, unknown>): { ok: true } {
    this.assertOms();
    const payload = body ?? {};
    const definitionId = text(payload.definitionId, 'definitionId');
    const version = text(payload.version, 'version');
    this.workflow.setActiveVersion(definitionId, version);
    return { ok: true };
  }
}
