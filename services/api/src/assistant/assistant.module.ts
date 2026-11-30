// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { ApprovalsModule } from '../approvals/approval.module';
import { ArchiveModule } from '../archive/archive.module';
import { AuditModule } from '../audit/audit.module';
import { BiModule } from '../bi/bi.module';
import { DbModule } from '../db/db.module';
import { InventoryModule } from '../inventory/inventory.module';
import { NotificationsModule } from '../notifications/notification.module';
import { ObservabilityModule } from '../observability/observability.module';
import { OrdersModule } from '../orders/orders.module';
import { ShipmentsModule } from '../shipments/shipment.module';
import { WorkflowModule } from '../workflow/workflow.module';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { CloudflareAiService } from './cloudflare-ai.service';

@Module({
  imports: [
    ApprovalsModule,
    ArchiveModule,
    AuditModule,
    BiModule,
    DbModule,
    InventoryModule,
    NotificationsModule,
    ObservabilityModule,
    OrdersModule,
    ShipmentsModule,
    WorkflowModule,
  ],
  controllers: [AssistantController],
  providers: [AssistantService, CloudflareAiService],
  exports: [AssistantService],
})
export class AssistantModule {}
