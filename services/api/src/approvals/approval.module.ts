// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AuditService } from '../audit/audit.service';
import { CoreClientModule } from '../core-client/core-client.module';
import { CoreClientService } from '../core-client/core-client.service';
import { ApprovalController } from './approval.controller';
import { ApprovalInternalController } from './approval.internal.controller';
import { ApprovalService } from './approval.service';
import { HttpApprovalsService } from './http-approvals.service';
import { APPROVAL_STORE, PostgresApprovalStore } from './approval.store';
import type { ApprovalStore } from './approval.types';
import { DbModule } from '../db/db.module';
import { DbService } from '../db/db.service';
import { TenantContextService } from '../tenant/tenant-context.service';
import { TenantModule } from '../tenant/tenant.module';

@Module({
  imports: [AuditModule, CoreClientModule, DbModule, TenantModule],
  controllers: [ApprovalController, ApprovalInternalController],
  providers: [
    {
      provide: APPROVAL_STORE,
      useFactory: (db: DbService) => new PostgresApprovalStore(db),
      inject: [DbService],
    },
    {
      // OMS gọi core qua HTTP; core-api (và test) dùng DB trực tiếp.
      provide: ApprovalService,
      useFactory: (
        audit: AuditService,
        store: ApprovalStore,
        core: CoreClientService,
        tenant: TenantContextService,
      ) =>
        process.env.APPROVALS_MODE === 'http'
          ? new HttpApprovalsService(core, tenant)
          : new ApprovalService(audit, store),
      inject: [
        AuditService,
        APPROVAL_STORE,
        CoreClientService,
        TenantContextService,
      ],
    },
  ],
  exports: [ApprovalService],
})
export class ApprovalsModule {}
