// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { ApprovalsModule } from '../approvals/approval.module';
import { AssignmentModule } from '../assignments/assignment.module';
import { DbModule } from '../db/db.module';
import { ShipmentsModule } from '../shipments/shipment.module';
import { TicketsModule } from '../tickets/tickets.module';
import { WorkflowModule } from '../workflow/workflow.module';
import { MyWorkController } from './my-work.controller';
import { MyWorkService } from './my-work.service';

// Inbox hợp nhất Tier 2 H: gom việc từ workflow/approval/ticket/assignment/
// BI/shipment theo quyền caller. Không tạo bảng mới.
@Module({
  imports: [
    WorkflowModule,
    ApprovalsModule,
    AssignmentModule,
    TicketsModule,
    DbModule,
    ShipmentsModule,
  ],
  controllers: [MyWorkController],
  providers: [MyWorkService],
})
export class MyWorkModule {}
