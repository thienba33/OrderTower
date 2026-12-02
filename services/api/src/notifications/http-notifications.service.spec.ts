// SPDX-License-Identifier: Apache-2.0
import type { Caller } from '../auth/auth.types';
import type { CoreClientService } from '../core-client/core-client.service';
import type { TenantContextService } from '../tenant/tenant-context.service';
import { HttpNotificationsService } from './http-notifications.service';

const caller: Caller = {
  userId: 'u-1',
  username: 'demo.dispatcher',
  roles: ['Điều phối viên'],
};

function makeCore() {
  return {
    listNotifications: jest.fn(async () => ({ items: [], unreadCount: 0 })),
    listAllNotifications: jest.fn(async () => ({
      items: [],
      total: 0,
      limit: 50,
      offset: 0,
    })),
    createNotification: jest.fn(async () => null),
    markNotificationRead: jest.fn(async () => ({ id: 1 })),
    markAllNotificationsRead: jest.fn(async () => ({ updated: 2 })),
  };
}

describe('HttpNotificationsService', () => {
  it('chuyển list/read/create sang CoreClient', async () => {
    const core = makeCore();
    const service = new HttpNotificationsService(
      core as unknown as CoreClientService,
      { getTenantId: () => 'tenant-a' } as unknown as TenantContextService,
    );
    await service.list(caller, { unreadOnly: true, limit: 5 });
    await service.listAllPage(10, 20);
    await service.create({
      type: 'sla.overdue',
      title: 'Quá hạn',
      body: 'Đơn quá hạn',
    });
    await service.markRead(caller, 7);
    await service.markAllRead(caller);

    expect(core.listNotifications).toHaveBeenCalledWith(caller, {
      unreadOnly: true,
      limit: 5,
    });
    expect(core.listAllNotifications).toHaveBeenCalledWith(10, 20);
    expect(core.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'sla.overdue' }),
      'tenant-a',
    );
    expect(core.markNotificationRead).toHaveBeenCalledWith(caller, 7);
    expect(core.markAllNotificationsRead).toHaveBeenCalledWith(caller);
  });

  it('listAll lấy trang đầu', async () => {
    const core = makeCore();
    const service = new HttpNotificationsService(
      core as unknown as CoreClientService,
    );
    await service.listAll(25);
    expect(core.listAllNotifications).toHaveBeenCalledWith(25, 0);
  });
});
