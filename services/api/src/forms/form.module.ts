// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AuditService } from '../audit/audit.service';
import { DbModule } from '../db/db.module';
import { DbService } from '../db/db.service';
import { FormController } from './form.controller';
import { FormService } from './form.service';
import { FORM_STORE, PostgresFormStore } from './form.store';
import type { FormStore } from './form.types';

@Module({
  imports: [AuditModule, DbModule],
  controllers: [FormController],
  providers: [
    {
      provide: FORM_STORE,
      useFactory: (db: DbService) => new PostgresFormStore(db),
      inject: [DbService],
    },
    {
      provide: FormService,
      useFactory: (store: FormStore, audit: AuditService) =>
        new FormService(store, audit),
      inject: [FORM_STORE, AuditService],
    },
  ],
  exports: [FormService],
})
export class FormsModule {}
