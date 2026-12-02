// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { AdminUsersModule } from '../admin-users/admin-users.module';
import { ApprovalsModule } from '../approvals/approval.module';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { DbModule } from '../db/db.module';
import { FormsModule } from '../forms/form.module';
import { NotificationsModule } from '../notifications/notification.module';
import { ObservabilityModule } from '../observability/observability.module';
import { OcrModule } from '../ocr/ocr.module';
import { OutboxModule } from '../outbox/outbox.module';
import { StorageModule } from '../storage/storage.module';
import { TenantModule } from '../tenant/tenant.module';
import { WorkflowModule } from '../workflow/workflow.module';

// Tier 1 — các module dùng chung, không chứa nghiệp vụ OMS.
// CoreModule là shared kernel cho giai đoạn chuyển tiếp: core-api chạy
// độc lập, còn oms-api import lại để giữ transaction của đơn hàng. Phase 2
// sẽ thay dần bằng HTTP client/outbox.
@Module({
  imports: [
    AdminUsersModule,
    ApprovalsModule,
    AuditModule,
    AuthModule,
    DbModule,
    FormsModule,
    NotificationsModule,
    ObservabilityModule,
    OcrModule,
    OutboxModule,
    StorageModule,
    TenantModule,
    WorkflowModule,
  ],
  exports: [
    AdminUsersModule,
    ApprovalsModule,
    AuditModule,
    AuthModule,
    DbModule,
    FormsModule,
    NotificationsModule,
    ObservabilityModule,
    OcrModule,
    OutboxModule,
    StorageModule,
    TenantModule,
    WorkflowModule,
  ],
})
export class CoreModule {}
