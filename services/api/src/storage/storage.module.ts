// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AuditService } from '../audit/audit.service';
import { CoreClientModule } from '../core-client/core-client.module';
import { CoreClientService } from '../core-client/core-client.service';
import { DbModule } from '../db/db.module';
import { DbService } from '../db/db.service';
import { OmsClientModule } from '../oms-client/oms-client.module';
import { OmsClientService } from '../oms-client/oms-client.service';
import { TenantContextService } from '../tenant/tenant-context.service';
import { TenantModule } from '../tenant/tenant.module';
import { ClamAvService } from './clamav.service';
import { HttpStorageService } from './http-storage.service';
import { OBJECT_STORAGE, InMemoryObjectStorage, S3ObjectStorage } from './object-storage';
import { StorageController } from './storage.controller';
import { StorageInternalController } from './storage.internal.controller';
import { StorageRetentionScheduler } from './storage-retention.scheduler';
import { StorageService } from './storage.service';
import { FILE_STORE, PostgresFileStore } from './storage.store';
import type { FileStore } from './storage.types';
import type { ObjectStorage } from './storage.types';

@Module({
  imports: [AuditModule, CoreClientModule, DbModule, OmsClientModule, TenantModule],
  controllers: [StorageController, StorageInternalController],
  providers: [
    ClamAvService,
    StorageRetentionScheduler,
    {
      provide: FILE_STORE,
      useFactory: (db: DbService) => new PostgresFileStore(db),
      inject: [DbService],
    },
    {
      provide: OBJECT_STORAGE,
      useFactory: () => {
        const endpoint = process.env.S3_ENDPOINT;
        if (!endpoint) {
          return new InMemoryObjectStorage();
        }
        return new S3ObjectStorage(
          process.env.S3_BUCKET ?? 'ordertower-chung-tu',
          endpoint,
          process.env.S3_ACCESS_KEY ?? '',
          process.env.S3_SECRET_KEY ?? '',
          process.env.S3_REGION ?? 'us-east-1',
          process.env.S3_PUBLIC_ENDPOINT,
        );
      },
    },
    {
      // OMS gọi core qua HTTP; core-api (và test) dùng S3/DB trực tiếp.
      provide: StorageService,
      useFactory: (
        store: FileStore,
        objects: ObjectStorage,
        db: DbService,
        clamav: ClamAvService,
        audit: AuditService,
        core: CoreClientService,
        tenant: TenantContextService,
        oms: OmsClientService,
      ) =>
        process.env.STORAGE_MODE === 'http'
          ? new HttpStorageService(core, tenant)
          : new StorageService(store, objects, db, clamav, audit, oms),
      inject: [
        FILE_STORE,
        OBJECT_STORAGE,
        DbService,
        ClamAvService,
        AuditService,
        CoreClientService,
        TenantContextService,
        OmsClientService,
      ],
    },
  ],
  exports: [StorageService, FILE_STORE, OBJECT_STORAGE],
})
export class StorageModule {}
