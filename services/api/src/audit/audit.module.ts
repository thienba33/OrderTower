// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';
import { OutboxAuditService } from './audit.outbox.service';
import { AUDIT_STORE, PostgresAuditStore } from './audit.store';
import type { AuditStore } from './audit.store';
import { DbModule } from '../db/db.module';
import { DbService } from '../db/db.service';

@Module({
  imports: [DbModule],
  controllers: [AuditController],
  providers: [
    {
      provide: AUDIT_STORE,
      useFactory: (db: DbService) => new PostgresAuditStore(db),
      inject: [DbService],
    },
    {
      // OMS ghi audit qua outbox; core-api (và test) ghi trực tiếp.
      provide: AuditService,
      useFactory: (store: AuditStore, db: DbService) =>
        process.env.AUDIT_MODE === 'outbox'
          ? new OutboxAuditService(store, db)
          : new AuditService(store),
      inject: [AUDIT_STORE, DbService],
    },
  ],
  exports: [AuditService],
})
export class AuditModule {}
