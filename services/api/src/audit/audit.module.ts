// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { AuditCheckpointController } from './audit-checkpoint.controller';
import { AuditCheckpointScheduler } from './audit-checkpoint.scheduler';
import { AuditCheckpointService } from './audit-checkpoint.service';
import {
  AUDIT_CHECKPOINT_SINK,
  ObjectStorageCheckpointSink,
} from './audit-checkpoint.sink';
import {
  AUDIT_CHECKPOINT_STORE,
  PostgresAuditCheckpointStore,
} from './audit-checkpoint.store';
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
import {
  InMemoryObjectStorage,
  S3ObjectStorage,
} from '../storage/object-storage';
import { TenantContextService } from '../tenant/tenant-context.service';
import { TenantModule } from '../tenant/tenant.module';

@Module({
  imports: [CoreClientModule, DbModule, TenantModule],
  controllers: [AuditController, AuditIngestController, AuditCheckpointController],
  providers: [
    {
      provide: AUDIT_STORE,
      useFactory: (db: DbService) => new PostgresAuditStore(db),
      inject: [DbService],
    },
    {
      provide: AUDIT_CHECKPOINT_STORE,
      useFactory: (db: DbService) => new PostgresAuditCheckpointStore(db),
      inject: [DbService],
    },
    {
      provide: AUDIT_CHECKPOINT_SINK,
      useFactory: () => {
        const endpoint = process.env.S3_ENDPOINT;
        if (!endpoint) {
          return new ObjectStorageCheckpointSink(
            new InMemoryObjectStorage(),
          );
        }
        const objectLock = process.env.AUDIT_WORM_OBJECT_LOCK === 'true';
        const primary = new S3ObjectStorage(
          process.env.AUDIT_CHECKPOINT_S3_BUCKET ||
            process.env.S3_BUCKET ||
            'ordertower-chung-tu',
          endpoint,
          process.env.S3_ACCESS_KEY ?? '',
          process.env.S3_SECRET_KEY ?? '',
          process.env.S3_REGION ?? 'us-east-1',
          process.env.S3_PUBLIC_ENDPOINT,
          objectLock,
        );
        const replicaBucket = process.env.AUDIT_REPLICA_S3_BUCKET;
        const replica = replicaBucket
          ? new S3ObjectStorage(
              replicaBucket,
              process.env.AUDIT_REPLICA_S3_ENDPOINT ?? endpoint,
              process.env.AUDIT_REPLICA_S3_ACCESS_KEY ??
                process.env.S3_ACCESS_KEY ??
                '',
              process.env.AUDIT_REPLICA_S3_SECRET_KEY ??
                process.env.S3_SECRET_KEY ??
                '',
              process.env.AUDIT_REPLICA_S3_REGION ??
                process.env.S3_REGION ??
                'us-east-1',
              undefined,
              objectLock,
            )
          : undefined;
        return new ObjectStorageCheckpointSink(primary, replica);
      },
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
    AuditCheckpointService,
    AuditCheckpointScheduler,
  ],
  exports: [AuditService, AuditCheckpointService],
})
export class AuditModule {}
