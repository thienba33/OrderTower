// SPDX-License-Identifier: Apache-2.0
import { forwardRef, Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { DbModule } from '../db/db.module';
import { DbService } from '../db/db.service';
import { ORDER_RESTRICTED_GUARD } from '../orders/order-restricted-guard';
import { OrdersModule } from '../orders/orders.module';
import { ORDER_STORE } from '../orders/orders.store';
import type { OrderStore } from '../orders/orders.types';
import { RETURN_STORE } from '../returns/return.store';
import type { ReturnStore } from '../returns/return.types';
import { ReturnsModule } from '../returns/return.module';
import { RestrictedGuardAdapter } from './restricted-guard.adapter';
import { RestrictedFlagsController } from './restricted-flag.controller';
import { RestrictedFlagsService } from './restricted-flag.service';
import {
  PostgresRestrictedFlagStore,
  RESTRICTED_FLAG_STORE,
} from './restricted-flag.store';
import type { RestrictedFlagStore } from './restricted-flag.types';

@Module({
  // Cờ cần đọc đơn và trả hàng để tính tỷ lệ hoàn. Hai mô-đun tham chiếu
  // nhau (đơn cần cổng chặn khách hạn chế, cờ cần đọc đơn) nên phía này
  // dùng forwardRef, giống cặp OrdersModule - ShipmentsModule; vòng lặp
  // chỉ ở mức mô-đun, mức service không lặp vì cổng đọc qua kho, không
  // qua RestrictedFlagsService.
  imports: [
    AuditModule,
    DbModule,
    forwardRef(() => OrdersModule),
    ReturnsModule,
  ],
  controllers: [RestrictedFlagsController],
  providers: [
    RestrictedFlagsService,
    {
      provide: RESTRICTED_FLAG_STORE,
      useFactory: (db: DbService) => new PostgresRestrictedFlagStore(db),
      inject: [DbService],
    },
    {
      provide: ORDER_RESTRICTED_GUARD,
      useFactory: (
        flags: RestrictedFlagStore,
        orders: OrderStore,
        returns: ReturnStore,
      ) => new RestrictedGuardAdapter(flags, orders, returns),
      inject: [RESTRICTED_FLAG_STORE, ORDER_STORE, RETURN_STORE],
    },
  ],
  exports: [RestrictedFlagsService, ORDER_RESTRICTED_GUARD],
})
export class RestrictedFlagModule {}
