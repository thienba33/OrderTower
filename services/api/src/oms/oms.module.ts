// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { AddressModule } from '../address/address.module';
import { AiAssignmentsModule } from '../ai-assignments/ai-assignments.module';
import { AssignmentModule } from '../assignments/assignment.module';
import { CallStatsModule } from '../call-stats/call-stats.module';
import { ChannelsModule } from '../channels/channel.module';
import { CskhAgentStatusModule } from '../cskh-agent-status/cskh-agent-status.module';
import { CustomersModule } from '../customers/customer.module';
import { DeliveryEventsModule } from '../delivery-events/delivery-event.module';
import { DispatchWavesModule } from '../dispatch-waves/dispatch-wave.module';
import { DriversModule } from '../drivers/driver.module';
import { InventoryModule } from '../inventory/inventory.module';
import { MyWorkModule } from '../my-work/my-work.module';
import { OrdersModule } from '../orders/orders.module';
import { PublicTrackingModule } from '../public-tracking/public-tracking.module';
import { RestrictedFlagModule } from '../restricted-flags/restricted-flag.module';
import { ReturnsModule } from '../returns/return.module';
import { SeedModule } from '../seed/seed.module';
import { ShipmentsModule } from '../shipments/shipment.module';
import { TicketsModule } from '../tickets/tickets.module';
import { VehiclesModule } from '../vehicles/vehicle.module';

// Tier 3 - nghiệp vụ OMS thuần. BI/catalog/archive/assistant/telemetry đã
// chuyển sang InsightModule (Tier 2 capability API).
@Module({
  imports: [
    AddressModule,
    AiAssignmentsModule,
    AssignmentModule,
    CallStatsModule,
    ChannelsModule,
    CskhAgentStatusModule,
    CustomersModule,
    DeliveryEventsModule,
    DispatchWavesModule,
    DriversModule,
    InventoryModule,
    MyWorkModule,
    OrdersModule,
    PublicTrackingModule,
    RestrictedFlagModule,
    ReturnsModule,
    SeedModule,
    ShipmentsModule,
    TicketsModule,
    VehiclesModule,
  ],
})
export class OmsModule {}
