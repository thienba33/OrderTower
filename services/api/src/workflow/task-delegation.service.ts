// SPDX-License-Identifier: Apache-2.0
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import {
  BUSINESS_ROLE,
} from '../auth/permissions';
import { mapKeycloakRolesToDefinitionRoles } from '../auth/roles';
import { KeycloakAdminService } from '../admin-users/keycloak-admin.service';
import { WorkflowInstanceService } from './instance.service';
import {
  WORKFLOW_DELEGATION_STORE,
  type WorkflowDelegationStore,
} from './task-delegation.store';
import type { WorkflowTaskDelegation } from './task-delegation.types';
import { WorkflowService } from './workflow.service';

@Injectable()
export class WorkflowDelegationService {
  private readonly logger = new Logger(WorkflowDelegationService.name);

  constructor(
    private readonly workflow: WorkflowService,
    private readonly instances: WorkflowInstanceService,
    private readonly audit: AuditService,
    @Inject(WORKFLOW_DELEGATION_STORE)
    private readonly store: WorkflowDelegationStore,
    @Optional()
    private readonly keycloak?: KeycloakAdminService,
  ) {}

  async delegate(
    instanceId: string,
    toUsername: string,
    reason: string | undefined,
    caller: Caller,
  ): Promise<WorkflowTaskDelegation> {
    this.assertCore();
    const target = toUsername.trim();
    if (target === '') {
      throw new BadRequestException('toUsername là bắt buộc.');
    }
    if (target === caller.username) {
      throw new BadRequestException('Không thể tự uỷ quyền cho chính mình.');
    }
    const instance = await this.instances.get(instanceId);
    if (instance.status !== 'active') {
      throw new BadRequestException(
        `Instance ${instanceId} đang ở trạng thái "${instance.status}", không uỷ quyền được.`,
      );
    }
    const transitions = this.workflow
      .getTransitions(instance.definitionId, instance.definitionVersion)
      .filter((transition) => transition.from === instance.currentState);
    const allowedRoles = [...new Set(transitions.map((item) => item.role))];
    if (!allowedRoles.some((role) => caller.roles.includes(role))) {
      throw new ForbiddenException(
        `Tài khoản ${caller.username} không có vai xử lý trạng thái "${instance.currentState}".`,
      );
    }
    await this.assertTargetHasRole(target, allowedRoles);
    const delegation = await this.store.save({
      instanceId,
      state: instance.currentState,
      delegatedBy: caller.username,
      delegatedTo: target,
      reason: reason?.trim() ?? '',
    });
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'workflow.task.delegated',
      orderId: instance.businessKey,
      from: caller.username,
      to: target,
      detail: `${instance.currentState}${delegation.reason ? `: ${delegation.reason}` : ''}`,
    });
    return delegation;
  }

  async revoke(id: number, caller: Caller): Promise<WorkflowTaskDelegation> {
    this.assertCore();
    const delegation = await this.store.findById(id);
    if (!delegation) {
      throw new NotFoundException(`Không tìm thấy uỷ quyền ${id}.`);
    }
    if (
      delegation.delegatedBy !== caller.username &&
      !caller.roles.includes(BUSINESS_ROLE.ADMIN) &&
      !caller.roles.includes(BUSINESS_ROLE.MANAGER)
    ) {
      throw new ForbiddenException(
        `Tài khoản ${caller.username} không được thu hồi uỷ quyền ${id}.`,
      );
    }
    const revoked = await this.store.revoke(id);
    if (!revoked) {
      throw new BadRequestException(`Uỷ quyền ${id} đã được thu hồi.`);
    }
    await this.audit.append({
      actor: caller.username,
      role: caller.roles[0] ?? '',
      action: 'workflow.task.delegation.revoked',
      orderId: delegation.instanceId,
      from: delegation.delegatedTo,
      to: caller.username,
      detail: delegation.state,
    });
    return { ...delegation, revokedAt: new Date().toISOString() };
  }

  async listMine(caller: Caller): Promise<WorkflowTaskDelegation[]> {
    if (process.env.DB_APP_ROLE === 'oms') {
      return [];
    }
    return this.store.listActiveForUser(caller.username);
  }

  private assertCore(): void {
    if (process.env.DB_APP_ROLE === 'oms') {
      throw new ForbiddenException(
        'Uỷ quyền task workflow chỉ có ở core-api.',
      );
    }
  }

  private async assertTargetHasRole(
    username: string,
    allowedRoles: string[],
  ): Promise<void> {
    if (!this.keycloak) {
      return;
    }
    try {
      const users = await this.keycloak.listUsers(username, 0, 20);
      const user = users.find((item) => item.username === username);
      if (!user) {
        throw new BadRequestException(
          `Không tìm thấy người dùng ${username}.`,
        );
      }
      const roles = await this.keycloak.getRoles(user.id);
      const keycloakRoles = Object.values(roles.clients).flat();
      const mapped = mapKeycloakRolesToDefinitionRoles(keycloakRoles);
      if (!mapped.some((role) => allowedRoles.includes(role))) {
        throw new BadRequestException(
          `Người dùng ${username} không có vai xử lý trạng thái này.`,
        );
      }
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      this.logger.warn(
        `Không kiểm tra được vai của ${username}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
