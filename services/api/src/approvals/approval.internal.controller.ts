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
import { TenantContextService } from '../tenant/tenant-context.service';
import { ApprovalService } from './approval.service';
import type {
  Approval,
  ApprovalStatus,
  RequestApprovalInput,
} from './approval.types';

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

function inputFrom(body: Record<string, unknown>): RequestApprovalInput {
  return {
    type: text(body.type, 'type'),
    subjectId: text(body.subjectId, 'subjectId'),
    reason: text(body.reason, 'reason'),
  };
}

// Endpoint nội bộ cho OMS dùng ApprovalService qua HTTP.
@Controller('approvals/internal')
@Public()
@UseGuards(InternalTokenGuard)
export class ApprovalInternalController {
  constructor(
    private readonly approvals: ApprovalService,
    private readonly tenant: TenantContextService,
  ) {}

  private assertCore(): void {
    if (process.env.DB_APP_ROLE === 'oms') {
      throw new ForbiddenException(
        'OMS không nhận approval internal; endpoint chỉ dành cho core-api.',
      );
    }
  }

  @Post('request')
  request(@Body() body: Record<string, unknown>): Promise<Approval> {
    this.assertCore();
    const payload = body ?? {};
    const caller = callerFrom(
      (payload.caller ?? {}) as Record<string, unknown>,
    );
    const tenantId =
      typeof payload.tenantId === 'string' ? payload.tenantId : caller.tenantId;
    return this.tenant.run(tenantId, () =>
      this.approvals.request(
        inputFrom((payload.input ?? {}) as Record<string, unknown>),
        caller,
      ),
    );
  }

  @Post('get')
  get(@Body() body: Record<string, unknown>): Promise<Approval> {
    this.assertCore();
    const payload = body ?? {};
    const id = text(payload.id, 'id');
    const tenantId =
      typeof payload.tenantId === 'string' ? payload.tenantId : undefined;
    return this.tenant.run(tenantId, () => this.approvals.get(id));
  }

  @Post('list')
  list(@Body() body: Record<string, unknown>): Promise<Approval[]> {
    this.assertCore();
    const payload = body ?? {};
    const filters = (payload.filters ?? {}) as {
      type?: string;
      subjectId?: string;
      status?: ApprovalStatus;
      requestedBy?: string;
    };
    const tenantId =
      typeof payload.tenantId === 'string' ? payload.tenantId : undefined;
    return this.tenant.run(tenantId, () => this.approvals.list(filters));
  }

  @Post('approve')
  approve(@Body() body: Record<string, unknown>): Promise<Approval> {
    this.assertCore();
    const payload = body ?? {};
    const caller = callerFrom(
      (payload.caller ?? {}) as Record<string, unknown>,
    );
    const id = text(payload.id, 'id');
    const reason =
      typeof payload.reason === 'string' ? payload.reason : undefined;
    return this.tenant.run(caller.tenantId, () =>
      this.approvals.approve(id, caller, reason),
    );
  }

  @Post('reject')
  reject(@Body() body: Record<string, unknown>): Promise<Approval> {
    this.assertCore();
    const payload = body ?? {};
    const caller = callerFrom(
      (payload.caller ?? {}) as Record<string, unknown>,
    );
    const id = text(payload.id, 'id');
    const reason = text(payload.reason, 'reason');
    return this.tenant.run(caller.tenantId, () =>
      this.approvals.reject(id, caller, reason),
    );
  }

  @Post('mark-applied')
  markApplied(@Body() body: Record<string, unknown>): Promise<Approval> {
    this.assertCore();
    const payload = body ?? {};
    const caller = callerFrom(
      (payload.caller ?? {}) as Record<string, unknown>,
    );
    const id = text(payload.id, 'id');
    return this.tenant.run(caller.tenantId, () =>
      this.approvals.markApplied(id, caller),
    );
  }
}
