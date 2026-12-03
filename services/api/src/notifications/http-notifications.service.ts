// SPDX-License-Identifier: Apache-2.0
import { Injectable, Optional } from '@nestjs/common';
import type { Caller } from '../auth/auth.types';
import { CoreClientService } from '../core-client/core-client.service';
import { TenantContextService } from '../tenant/tenant-context.service';
import type {
  NewNotification,
  Notification,
  NotificationFilters,
  NotificationList,
  NotificationPage,
} from './notification.types';

// NotificationsService cho OMS: mọi thao tác đi qua core-api bằng
// INTERNAL_API_TOKEN. OMS không đọc/ghi bảng core.notifications.
@Injectable()
export class HttpNotificationsService {
  constructor(
    private readonly core: CoreClientService,
    @Optional() private readonly tenant?: TenantContextService,
  ) {}

  async list(
    caller: Caller,
    filters: NotificationFilters,
  ): Promise<NotificationList> {
    return this.core.listNotifications(caller, filters);
  }

  async listAll(limit = 50): Promise<Notification[]> {
    return (await this.listAllPage(limit, 0)).items;
  }

  async listAllPage(limit = 50, offset = 0): Promise<NotificationPage> {
    return this.core.listAllNotifications(limit, offset);
  }

  async create(input: NewNotification): Promise<Notification | null> {
    return this.core.createNotification(input, this.tenant?.getTenantId());
  }

  async markRead(caller: Caller, id: number): Promise<Notification> {
    return this.core.markNotificationRead(caller, id);
  }

  async markAllRead(caller: Caller): Promise<{ updated: number }> {
    return this.core.markAllNotificationsRead(caller);
  }
}
