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
import { NotificationsService } from './notification.service';
import type {
  NewNotification,
  Notification,
  NotificationList,
  NotificationPage,
} from './notification.types';

function text(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BadRequestException(`${field} phải là chuỗi không rỗng.`);
  }
  return value;
}

function optionalText(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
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

function notificationFrom(body: Record<string, unknown>): NewNotification {
  const type = text(body.type, 'type');
  if (type !== 'sla.overdue' && type !== 'sla.escalation') {
    throw new BadRequestException('type không hợp lệ.');
  }
  return {
    type,
    title: text(body.title, 'title'),
    body: text(body.body, 'body'),
    entityType: optionalText(body.entityType),
    entityId: optionalText(body.entityId),
    actionHref: optionalText(body.actionHref),
    audienceRole: optionalText(body.audienceRole),
    audienceUser: optionalText(body.audienceUser),
    dedupKey: optionalText(body.dedupKey),
  };
}

// Endpoint nội bộ cho OMS dùng NotificationsService qua HTTP. Bảo vệ bằng
// INTERNAL_API_TOKEN; chỉ core-api được nhận.
@Controller('notifications/internal')
@Public()
@UseGuards(InternalTokenGuard)
export class NotificationInternalController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly tenant: TenantContextService,
  ) {}

  private assertCore(): void {
    if (process.env.DB_APP_ROLE === 'oms') {
      throw new ForbiddenException(
        'OMS không nhận notification internal; endpoint chỉ dành cho core-api.',
      );
    }
  }

  @Post('ingest')
  ingest(@Body() body: Record<string, unknown>): Promise<Notification | null> {
    this.assertCore();
    const payload = body ?? {};
    const tenantId =
      typeof payload.tenantId === 'string' ? payload.tenantId : undefined;
    return this.tenant.run(tenantId, () =>
      this.notifications.create(notificationFrom(payload)),
    );
  }

  @Post('list')
  list(@Body() body: Record<string, unknown>): Promise<NotificationList> {
    this.assertCore();
    const payload = body ?? {};
    const caller = callerFrom(
      (payload.caller ?? {}) as Record<string, unknown>,
    );
    const filters =
      (payload.filters ?? {}) as {
        unreadOnly?: boolean;
        limit?: number;
      };
    return this.tenant.run(caller.tenantId, () =>
      this.notifications.list(caller, filters),
    );
  }

  @Post('all')
  all(@Body() body: Record<string, unknown>): Promise<NotificationPage> {
    this.assertCore();
    const payload = body ?? {};
    const limit = payload.limit === undefined ? undefined : Number(payload.limit);
    const offset =
      payload.offset === undefined ? undefined : Number(payload.offset);
    return this.notifications.listAllPage(limit, offset);
  }

  @Post('read')
  read(@Body() body: Record<string, unknown>): Promise<Notification> {
    this.assertCore();
    const payload = body ?? {};
    const caller = callerFrom(
      (payload.caller ?? {}) as Record<string, unknown>,
    );
    const id = Number(payload.id);
    if (!Number.isSafeInteger(id) || id < 1) {
      throw new BadRequestException('id phải là số nguyên dương.');
    }
    return this.tenant.run(caller.tenantId, () =>
      this.notifications.markRead(caller, id),
    );
  }

  @Post('read-all')
  readAll(
    @Body() body: Record<string, unknown>,
  ): Promise<{ updated: number }> {
    this.assertCore();
    const payload = body ?? {};
    const caller = callerFrom(
      (payload.caller ?? {}) as Record<string, unknown>,
    );
    return this.tenant.run(caller.tenantId, () =>
      this.notifications.markAllRead(caller),
    );
  }
}
