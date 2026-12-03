// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { CoreClientModule } from '../core-client/core-client.module';
import { CoreClientService } from '../core-client/core-client.service';
import { DbModule } from '../db/db.module';
import { DbService } from '../db/db.service';
import { TenantContextService } from '../tenant/tenant-context.service';
import { TenantModule } from '../tenant/tenant.module';
import { HttpNotificationsService } from './http-notifications.service';
import { NotificationInternalController } from './notification.internal.controller';
import { NotificationsController } from './notification.controller';
import { NotificationsService } from './notification.service';

@Module({
  imports: [CoreClientModule, DbModule, TenantModule],
  controllers: [NotificationsController, NotificationInternalController],
  providers: [
    {
      // OMS gọi core qua HTTP; core-api (và test) dùng DB trực tiếp.
      provide: NotificationsService,
      useFactory: (
        db: DbService,
        core: CoreClientService,
        tenant: TenantContextService,
      ) =>
        process.env.NOTIFICATIONS_MODE === 'http'
          ? new HttpNotificationsService(core, tenant)
          : new NotificationsService(db),
      inject: [DbService, CoreClientService, TenantContextService],
    },
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
