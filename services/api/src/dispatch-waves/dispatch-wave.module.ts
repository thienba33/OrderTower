// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { DbModule } from '../db/db.module';
import { DbService } from '../db/db.service';
import { DriversModule } from '../drivers/driver.module';
import { OrdersModule } from '../orders/orders.module';
import { ShipmentsModule } from '../shipments/shipment.module';
import { VehiclesModule } from '../vehicles/vehicle.module';
import { DispatchWaveController } from './dispatch-wave.controller';
import { DispatchWaveService } from './dispatch-wave.service';
import {
  DISPATCH_WAVE_REQUEST_STORE,
  DISPATCH_WAVE_STORE,
  PostgresDispatchWaveRequestStore,
  PostgresDispatchWaveStore,
} from './dispatch-wave.store';

@Module({
  imports: [
    AuditModule,
    DbModule,
    DriversModule,
    OrdersModule,
    ShipmentsModule,
    VehiclesModule,
  ],
  controllers: [DispatchWaveController],
  providers: [
    DispatchWaveService,
    {
      provide: DISPATCH_WAVE_STORE,
      useFactory: (db: DbService) => new PostgresDispatchWaveStore(db),
      inject: [DbService],
    },
    {
      provide: DISPATCH_WAVE_REQUEST_STORE,
      useFactory: (db: DbService) =>
        new PostgresDispatchWaveRequestStore(db),
      inject: [DbService],
    },
  ],
  exports: [DispatchWaveService],
})
export class DispatchWavesModule {}
