// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { ApprovalsModule } from '../approvals/approval.module';
import { AuditModule } from '../audit/audit.module';
import { AuditService } from '../audit/audit.service';
import { CoreClientModule } from '../core-client/core-client.module';
import { CoreClientService } from '../core-client/core-client.service';
import { DbModule } from '../db/db.module';
import { DbService } from '../db/db.service';
import { IdSequenceService } from '../db/id-sequence';
import { OmsClientModule } from '../oms-client/oms-client.module';
import { TenantContextService } from '../tenant/tenant-context.service';
import { TenantModule } from '../tenant/tenant.module';
import { WorkflowDeploymentController } from './deployment.controller';
import { WorkflowDeploymentService } from './deployment.service';
import { HttpWorkflowInstanceService } from './http-instance.service';
import { HttpWorkflowVersionStore } from './http-version.store';
import { WorkflowInstanceController } from './instance.controller';
import { WorkflowInstanceService } from './instance.service';
import {
  PostgresWorkflowInstanceStore,
  WORKFLOW_INSTANCE_STORE,
} from './instance.store';
import type { WorkflowInstanceStore } from './instance.types';
import {
  PostgresWorkflowVersionStore,
  WORKFLOW_VERSION_STORE,
} from './version.store';
import { WorkflowTaskController } from './task.controller';
import { WorkflowTaskService } from './task.service';
import { WorkflowDelegationService } from './task-delegation.service';
import {
  PostgresWorkflowDelegationStore,
  WORKFLOW_DELEGATION_STORE,
} from './task-delegation.store';
import { KeycloakAdminService } from '../admin-users/keycloak-admin.service';
import { WorkflowController } from './workflow.controller';
import { BpmnRuntimeController } from './bpmn-runtime.controller';
import { BpmnRuntimeService } from './bpmn-runtime.service';
import {
  BPMN_RUNTIME_STORE,
  PostgresBpmnRuntimeStore,
} from './bpmn-runtime.store';
import { WorkflowCompensationScheduler } from './workflow-compensation.scheduler';
import { WorkflowCompensationService } from './workflow-compensation.service';
import {
  PostgresWorkflowCompensationStore,
  WORKFLOW_COMPENSATION_STORE,
} from './workflow-compensation.store';
import { WorkflowInternalController } from './workflow.internal.controller';
import { WorkflowDefinitionInternalController } from './workflow-definition.internal.controller';
import { WorkflowService } from './workflow.service';
import { BpmnService } from './bpmn.service';
import { WorkflowDefinitionService } from './workflow-definition.service';
import {
  PostgresWorkflowDefinitionStore,
  WORKFLOW_DEFINITION_STORE,
} from './workflow-definition.store';

@Module({
  imports: [
    ApprovalsModule,
    AuditModule,
    CoreClientModule,
    DbModule,
    OmsClientModule,
    TenantModule,
  ],
  controllers: [
    WorkflowController,
    WorkflowInstanceController,
    WorkflowTaskController,
    WorkflowDeploymentController,
    WorkflowInternalController,
    WorkflowDefinitionInternalController,
    BpmnRuntimeController,
  ],
  providers: [
    WorkflowService,
    BpmnService,
    WorkflowDefinitionService,
    WorkflowTaskService,
    WorkflowDelegationService,
    BpmnRuntimeService,
    KeycloakAdminService,
    {
      provide: BPMN_RUNTIME_STORE,
      useFactory: (db: DbService) => new PostgresBpmnRuntimeStore(db),
      inject: [DbService],
    },
    {
      provide: WORKFLOW_DELEGATION_STORE,
      useFactory: (db: DbService) =>
        new PostgresWorkflowDelegationStore(db),
      inject: [DbService],
    },
    WorkflowDeploymentService,
    WorkflowCompensationService,
    WorkflowCompensationScheduler,
    {
      provide: WORKFLOW_DEFINITION_STORE,
      useFactory: (db: DbService) =>
        new PostgresWorkflowDefinitionStore(db),
      inject: [DbService],
    },
    {
      provide: WORKFLOW_COMPENSATION_STORE,
      useFactory: (db: DbService) =>
        new PostgresWorkflowCompensationStore(db),
      inject: [DbService],
    },
    {
      // OMS gọi core qua HTTP; core-api (và test) dùng DB trực tiếp.
      provide: WorkflowInstanceService,
      useFactory: (
        workflow: WorkflowService,
        audit: AuditService,
        store: WorkflowInstanceStore,
        sequences: IdSequenceService,
        core: CoreClientService,
        tenant: TenantContextService,
      ) =>
        process.env.WORKFLOW_MODE === 'http'
          ? new HttpWorkflowInstanceService(core, tenant)
          : new WorkflowInstanceService(workflow, audit, store, sequences),
      inject: [
        WorkflowService,
        AuditService,
        WORKFLOW_INSTANCE_STORE,
        IdSequenceService,
        CoreClientService,
        TenantContextService,
      ],
    },
    {
      provide: WORKFLOW_INSTANCE_STORE,
      useFactory: (db: DbService) =>
        new PostgresWorkflowInstanceStore(db),
      inject: [DbService],
    },
    {
      provide: WORKFLOW_VERSION_STORE,
      useFactory: (db: DbService, core: CoreClientService) =>
        process.env.WORKFLOW_MODE === 'http'
          ? new HttpWorkflowVersionStore(core)
          : new PostgresWorkflowVersionStore(db),
      inject: [DbService, CoreClientService],
    },
  ],
  exports: [
    WorkflowService,
    BpmnService,
    WorkflowDefinitionService,
    WorkflowInstanceService,
    WorkflowTaskService,
    WorkflowDelegationService,
    BpmnRuntimeService,
    WorkflowCompensationService,
    WORKFLOW_VERSION_STORE,
  ],
})
export class WorkflowModule {}
