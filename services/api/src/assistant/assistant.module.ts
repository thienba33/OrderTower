// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { ApprovalsModule } from '../approvals/approval.module';
import { ArchiveModule } from '../archive/archive.module';
import { AuditModule } from '../audit/audit.module';
import { BiModule } from '../bi/bi.module';
import { DbModule } from '../db/db.module';
import { DriversModule } from '../drivers/driver.module';
import { InventoryModule } from '../inventory/inventory.module';
import { NotificationsModule } from '../notifications/notification.module';
import { ObservabilityModule } from '../observability/observability.module';
import { OrdersModule } from '../orders/orders.module';
import { ShipmentsModule } from '../shipments/shipment.module';
import { VehiclesModule } from '../vehicles/vehicle.module';
import { WorkflowModule } from '../workflow/workflow.module';
import { AssistantAiService } from './assistant-ai.service';
import { AssistantController } from './assistant.controller';
import { AssistantConversationService } from './assistant-conversation.service';
import { AssistantRateLimitService } from './assistant-rate-limit.service';
import { AssistantService } from './assistant.service';
import { AssistantWriteService } from './assistant-write.service';
import { CloudflareAiService } from './cloudflare-ai.service';
import { OpenAiCompatibleAiService } from './openai-compatible-ai.service';

@Module({
  imports: [
    ApprovalsModule,
    ArchiveModule,
    AuditModule,
    BiModule,
    DbModule,
    DriversModule,
    InventoryModule,
    NotificationsModule,
    ObservabilityModule,
    OrdersModule,
    ShipmentsModule,
    VehiclesModule,
    WorkflowModule,
  ],
  controllers: [AssistantController],
  providers: [
    AssistantService,
    AssistantAiService,
    AssistantConversationService,
    AssistantRateLimitService,
    AssistantWriteService,
    CloudflareAiService,
    OpenAiCompatibleAiService,
  ],
  exports: [
    AssistantService,
    AssistantAiService,
    AssistantConversationService,
    AssistantRateLimitService,
    AssistantWriteService,
  ],
})
export class AssistantModule {}
