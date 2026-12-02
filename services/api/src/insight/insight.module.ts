// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { ArchiveModule } from '../archive/archive.module';
import { AssistantModule } from '../assistant/assistant.module';
import { AutomationModule } from '../automation/automation.module';
import { BiModule } from '../bi/bi.module';
import { CatalogModule } from '../catalog/catalog.module';
import { TelemetryModule } from '../telemetry/telemetry.module';

// Tier 2 capability services: BI/catalog/archive/assistant/telemetry.
// Tách khỏi OmsModule để OMS chỉ còn nghiệp vụ; các module này vẫn dùng
// chung provider OMS trong giai đoạn chuyển tiếp.
@Module({
  imports: [
    ArchiveModule,
    AssistantModule,
    AutomationModule,
    BiModule,
    CatalogModule,
    TelemetryModule,
  ],
})
export class InsightModule {}
