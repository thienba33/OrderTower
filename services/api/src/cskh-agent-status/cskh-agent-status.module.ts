// SPDX-License-Identifier: Apache-2.0
import { forwardRef, Module } from '@nestjs/common';
import { AiAssignmentsModule } from '../ai-assignments/ai-assignments.module';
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
  // forwardRef với AiAssignmentsModule: trạng thái cần TelesaleService để
  // tự gán cuộc khi về 'Sẵn sàng', TelesaleService lại cần trạng thái để
  // chặn lấy cuộc khi 'Tạm dừng'. Vòng lặp chỉ ở mức mô-đun, cả hai phía
  // đều dùng forwardRef, giống cặp OrdersModule - AddressModule.
  imports: [
    AuditModule,
    DbModule,
    forwardRef(() => AiAssignmentsModule),
  ],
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
