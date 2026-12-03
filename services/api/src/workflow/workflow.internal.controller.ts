// SPDX-License-Identifier: Apache-2.0
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Inject,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { Caller } from '../auth/auth.types';
import { InternalTokenGuard } from '../auth/internal-token.guard';
import { Public } from '../auth/public.decorator';
import { TenantContextService } from '../tenant/tenant-context.service';
import { WorkflowInstanceService } from './instance.service';
import {
  WorkflowTransitionDeniedError,
  type StartInstanceInput,
  type TransitionInstanceInput,
  type WorkflowInstance,
  type WorkflowInstanceStatus,
} from './instance.types';
import { WORKFLOW_VERSION_STORE } from './version.store';
import type { WorkflowVersionStore } from './version.store';

function text(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BadRequestException(`${field} phải là chuỗi không rỗng.`);
  }
  return value;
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

@Controller('workflow/internal/instances')
@Public()
@UseGuards(InternalTokenGuard)
export class WorkflowInternalController {
  constructor(
    private readonly instances: WorkflowInstanceService,
    private readonly tenant: TenantContextService,
    @Inject(WORKFLOW_VERSION_STORE)
    private readonly versions: WorkflowVersionStore,
  ) {}

  private assertCore(): void {
    if (process.env.DB_APP_ROLE === 'oms') {
      throw new ForbiddenException(
        'OMS không nhận workflow internal; endpoint chỉ dành cho core-api.',
      );
    }
  }

  @Post('start')
  start(@Body() body: Record<string, unknown>): Promise<WorkflowInstance> {
    this.assertCore();
    const payload = body ?? {};
    const caller = callerFrom(
      (payload.caller ?? {}) as Record<string, unknown>,
    );
    const input = (payload.input ?? {}) as StartInstanceInput;
    const tenantId =
      typeof payload.tenantId === 'string' ? payload.tenantId : caller.tenantId;
    const at = typeof payload.at === 'string' ? payload.at : undefined;
    return this.tenant.run(tenantId, () =>
      this.instances.start(input, caller, { at }),
    );
  }

  @Post('transition')
  async transition(
    @Body() body: Record<string, unknown>,
  ): Promise<WorkflowInstance> {
    this.assertCore();
    const payload = body ?? {};
    const caller = callerFrom(
      (payload.caller ?? {}) as Record<string, unknown>,
    );
    const id = text(payload.id, 'id');
    const input = (payload.input ?? {}) as TransitionInstanceInput;
    const at = typeof payload.at === 'string' ? payload.at : undefined;
    try {
      return await this.tenant.run(caller.tenantId, () =>
        this.instances.transition(id, input, caller, {
          skipRoleCheck: payload.skipRoleCheck === true,
          at,
          deferDenialAudit: payload.deferDenialAudit === true,
        }),
      );
    } catch (error) {
      if (error instanceof WorkflowTransitionDeniedError) {
        throw new ConflictException(error.reason);
      }
      throw error;
    }
  }

  @Post('get')
  get(@Body() body: Record<string, unknown>): Promise<WorkflowInstance> {
    this.assertCore();
    const payload = body ?? {};
    const tenantId =
      typeof payload.tenantId === 'string' ? payload.tenantId : undefined;
    return this.tenant.run(tenantId, () =>
      this.instances.get(text(payload.id, 'id')),
    );
  }

  @Post('find')
  find(
    @Body() body: Record<string, unknown>,
  ): Promise<WorkflowInstance | null> {
    this.assertCore();
    const payload = body ?? {};
    const tenantId =
      typeof payload.tenantId === 'string' ? payload.tenantId : undefined;
    return this.tenant.run(tenantId, () =>
      this.instances.findByBusinessKey(
        text(payload.definitionId, 'definitionId'),
        text(payload.businessKey, 'businessKey'),
      ),
    );
  }

  @Post('list')
  list(@Body() body: Record<string, unknown>): Promise<WorkflowInstance[]> {
    this.assertCore();
    const payload = body ?? {};
    const filters = (payload.filters ?? {}) as {
      definitionId?: string;
      businessKey?: string;
      status?: WorkflowInstanceStatus;
    };
    const tenantId =
      typeof payload.tenantId === 'string' ? payload.tenantId : undefined;
    return this.tenant.run(tenantId, () => this.instances.list(filters));
  }

  @Post('suspend')
  suspend(@Body() body: Record<string, unknown>): Promise<WorkflowInstance> {
    this.assertCore();
    const payload = body ?? {};
    const caller = callerFrom(
      (payload.caller ?? {}) as Record<string, unknown>,
    );
    const reason =
      typeof payload.reason === 'string' ? payload.reason : undefined;
    return this.tenant.run(caller.tenantId, () =>
      this.instances.suspend(text(payload.id, 'id'), caller, reason),
    );
  }

  @Post('revert')
  revert(@Body() body: Record<string, unknown>): Promise<WorkflowInstance> {
    this.assertCore();
    const payload = body ?? {};
    const caller = callerFrom(
      (payload.caller ?? {}) as Record<string, unknown>,
    );
    return this.tenant.run(caller.tenantId, () =>
      this.instances.revertTransition(
        text(payload.id, 'id'),
        text(payload.expectedTo, 'expectedTo'),
        caller,
        typeof payload.reason === 'string' ? payload.reason : undefined,
      ),
    );
  }

  @Post('resume')
  resume(@Body() body: Record<string, unknown>): Promise<WorkflowInstance> {
    this.assertCore();
    const payload = body ?? {};
    const caller = callerFrom(
      (payload.caller ?? {}) as Record<string, unknown>,
    );
    return this.tenant.run(caller.tenantId, () =>
      this.instances.resume(text(payload.id, 'id'), caller),
    );
  }

  @Post('terminate')
  terminate(@Body() body: Record<string, unknown>): Promise<WorkflowInstance> {
    this.assertCore();
    const payload = body ?? {};
    const caller = callerFrom(
      (payload.caller ?? {}) as Record<string, unknown>,
    );
    return this.tenant.run(caller.tenantId, () =>
      this.instances.terminate(
        text(payload.id, 'id'),
        caller,
        text(payload.reason, 'reason'),
      ),
    );
  }

  @Post('versions/list')
  async listVersions(): Promise<Record<string, string>> {
    this.assertCore();
    const active = await this.versions.listActiveVersions();
    return Object.fromEntries(active.entries());
  }

  @Post('versions/set')
  async setVersion(
    @Body() body: Record<string, unknown>,
  ): Promise<{ ok: true }> {
    this.assertCore();
    const payload = body ?? {};
    await this.versions.setActiveVersion(
      text(payload.definitionId, 'definitionId'),
      text(payload.version, 'version'),
      text(payload.updatedBy, 'updatedBy'),
    );
    return { ok: true };
  }
}
