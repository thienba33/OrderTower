// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { DbModule } from '../db/db.module';
import { DbService } from '../db/db.service';
import { CskhAgentStatusController } from './cskh-agent-status.controller';
import { CskhAgentStatusService } from './cskh-agent-status.service';
import {
  CSKH_AGENT_STATUS_STORE,
  PostgresCskhAgentStatusStore,
} from './cskh-agent-status.store';

@Module({
  imports: [AuditModule, DbModule],
  controllers: [CskhAgentStatusController],
  providers: [
    CskhAgentStatusService,
    {
      provide: CSKH_AGENT_STATUS_STORE,
      useFactory: (db: DbService) => new PostgresCskhAgentStatusStore(db),
      inject: [DbService],
    },
  ],
  exports: [CskhAgentStatusService],
})
export class CskhAgentStatusModule {}
