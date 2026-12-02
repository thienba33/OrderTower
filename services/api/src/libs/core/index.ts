// SPDX-License-Identifier: Apache-2.0
// Điểm vào công khai của Tier 1 core. Các module vẫn nằm trong src/ để tránh
// di chuyển lớn; barrel này là boundary để dependency-cruiser chặn core → OMS.
export { CoreAppModule } from '../../core/core-app.module';
export { CoreModule } from '../../core/core.module';
export { AdminUsersModule } from '../../admin-users/admin-users.module';
export { ApprovalsModule } from '../../approvals/approval.module';
export { AuditModule } from '../../audit/audit.module';
export { AuthModule } from '../../auth/auth.module';
export { DbModule } from '../../db/db.module';
export { FormsModule } from '../../forms/form.module';
export { NotificationsModule } from '../../notifications/notification.module';
export { ObservabilityModule } from '../../observability/observability.module';
export { OcrModule } from '../../ocr/ocr.module';
export { OutboxModule } from '../../outbox/outbox.module';
export { StorageModule } from '../../storage/storage.module';
export { TenantModule } from '../../tenant/tenant.module';
export { WorkflowModule } from '../../workflow/workflow.module';
