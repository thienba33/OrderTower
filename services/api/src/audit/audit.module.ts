// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { AuditController } from './audit.controller';
import { AuditIngestController } from './audit.ingest.controller';
import { AuditService } from './audit.service';
import { AuditOutboxPublisher } from './audit-outbox.publisher';
import { OutboxAuditService } from './audit.outbox.service';
import { AUDIT_STORE, PostgresAuditStore } from './audit.store';
import type { AuditStore } from './audit.store';
import { CoreClientModule } from '../core-client/core-client.module';
import { CoreClientService } from '../core-client/core-client.service';
import { DbModule } from '../db/db.module';
import { DbService } from '../db/db.service';
import { TenantContextService } from '../tenant/tenant-context.service';
import { TenantModule } from '../tenant/tenant.module';

@Module({
  imports: [CoreClientModule, DbModule, TenantModule],
  controllers: [AuditController, AuditIngestController],
  providers: [
    {
      provide: AUDIT_STORE,
      useFactory: (db: DbService) => new PostgresAuditStore(db),
      inject: [DbService],
    },
    {
      // OMS ghi audit qua outbox; core-api (và test) ghi trực tiếp.
      provide: AuditService,
      useFactory: (
        store: AuditStore,
        db: DbService,
        tenant: TenantContextService,
        core: CoreClientService,
      ) =>
        process.env.AUDIT_MODE === 'outbox'
          ? new OutboxAuditService(store, db, tenant, core)
          : new AuditService(store),
      inject: [
        AUDIT_STORE,
        DbService,
        TenantContextService,
        CoreClientService,
      ],
    },
    AuditOutboxPublisher,
  ],
  exports: [AuditService],
})
export class AuditModule {}
