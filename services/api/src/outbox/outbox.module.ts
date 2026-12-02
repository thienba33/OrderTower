// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { DbModule } from '../db/db.module';
import { DbService } from '../db/db.service';
import { TenantModule } from '../tenant/tenant.module';
import { OutboxController } from './outbox.controller';
import { OutboxRelayScheduler } from './outbox-relay.scheduler';
import { OutboxService } from './outbox.service';
import { OUTBOX_STORE, PostgresOutboxStore } from './outbox.store';

@Module({
  imports: [AuditModule, DbModule, TenantModule],
  controllers: [OutboxController],
  providers: [
    OutboxService,
    OutboxRelayScheduler,
    {
      provide: OUTBOX_STORE,
      useFactory: (db: DbService) => new PostgresOutboxStore(db),
      inject: [DbService],
    },
  ],
  exports: [OutboxService],
})
export class OutboxModule {}
