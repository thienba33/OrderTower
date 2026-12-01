// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { AddressModule } from '../address/address.module';
import { AiAssignmentsModule } from '../ai-assignments/ai-assignments.module';
import { ArchiveModule } from '../archive/archive.module';
import { AssignmentModule } from '../assignments/assignment.module';
import { AssistantModule } from '../assistant/assistant.module';
import { AutomationModule } from '../automation/automation.module';
import { BiModule } from '../bi/bi.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ChannelsModule } from '../channels/channel.module';
import { CustomersModule } from '../customers/customer.module';
import { DeliveryEventsModule } from '../delivery-events/delivery-event.module';
import { DriversModule } from '../drivers/driver.module';
import { InventoryModule } from '../inventory/inventory.module';
import { OrdersModule } from '../orders/orders.module';
import { PublicTrackingModule } from '../public-tracking/public-tracking.module';
import { RestrictedFlagModule } from '../restricted-flags/restricted-flag.module';
import { ReturnsModule } from '../returns/return.module';
import { SeedModule } from '../seed/seed.module';
import { ShipmentsModule } from '../shipments/shipment.module';
import { TelemetryModule } from '../telemetry/telemetry.module';
import { TicketsModule } from '../tickets/tickets.module';
import { VehiclesModule } from '../vehicles/vehicle.module';

// Tier 3 — nghiệp vụ OMS. Không chứa controller/module của Tier 1.
// Các module OMS import module lõi trực tiếp (shared kernel) để giữ
// transaction hiện tại; Phase 2 sẽ thay dần bằng CoreClient/outbox.
@Module({
  imports: [
    AddressModule,
    AiAssignmentsModule,
    ArchiveModule,
    AssignmentModule,
    AssistantModule,
    AutomationModule,
    BiModule,
    CatalogModule,
    ChannelsModule,
    CustomersModule,
    DeliveryEventsModule,
    DriversModule,
    InventoryModule,
    OrdersModule,
    PublicTrackingModule,
    RestrictedFlagModule,
    ReturnsModule,
    SeedModule,
    ShipmentsModule,
    TelemetryModule,
    TicketsModule,
    VehiclesModule,
  ],
})
export class OmsModule {}
