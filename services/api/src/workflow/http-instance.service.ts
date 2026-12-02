// SPDX-License-Identifier: Apache-2.0
import { Injectable, Optional } from '@nestjs/common';
import type { Caller } from '../auth/auth.types';
import { CoreClientError, CoreClientService } from '../core-client/core-client.service';
import { TenantContextService } from '../tenant/tenant-context.service';
import type { Queryable } from '../db/db.types';
import type {
  StartInstanceInput,
  TransitionInstanceInput,
  WorkflowInstance,
  WorkflowInstanceStatus,
} from './instance.types';
import { WorkflowTransitionDeniedError } from './instance.types';

interface TransitionOptions {
  skipRoleCheck?: boolean;
  at?: string;
  client?: Queryable;
  deferDenialAudit?: boolean;
}

// WorkflowInstanceService cho OMS: instance/definition do core quản lý qua
// HTTP. Lưu ý: client transaction của OMS không áp dụng cho core; đây là
// giai đoạn chuyển tiếp trước saga/outbox đầy đủ.
@Injectable()
export class HttpWorkflowInstanceService {
  constructor(
    private readonly core: CoreClientService,
    @Optional() private readonly tenant?: TenantContextService,
  ) {}

  async start(
    input: StartInstanceInput,
    caller: Caller,
    opts?: { at?: string; client?: Queryable },
  ): Promise<WorkflowInstance> {
    return this.core.startWorkflowInstance(
      input,
      caller,
      caller.tenantId ?? this.tenant?.getTenantId(),
      opts?.at,
    );
  }

  async get(
    id: string,
    _client?: Queryable,
    _forUpdate = false,
  ): Promise<WorkflowInstance> {
    return this.core.getWorkflowInstance(id, this.tenant?.getTenantId());
  }

  async findByBusinessKey(
    definitionId: string,
    businessKey: string,
    _client?: Queryable,
    _forUpdate = false,
  ): Promise<WorkflowInstance | null> {
    return this.core.findWorkflowInstance(
      definitionId,
      businessKey,
      this.tenant?.getTenantId(),
    );
  }

  async list(filters: {
    definitionId?: string;
    businessKey?: string;
    status?: WorkflowInstanceStatus;
  }): Promise<WorkflowInstance[]> {
    return this.core.listWorkflowInstances(
      filters,
      this.tenant?.getTenantId(),
    );
  }

  async transition(
    id: string,
    input: TransitionInstanceInput,
    caller: Caller,
    options?: TransitionOptions,
  ): Promise<WorkflowInstance> {
    try {
      return await this.core.transitionWorkflowInstance(id, input, caller, {
        skipRoleCheck: options?.skipRoleCheck,
        at: options?.at,
        deferDenialAudit: options?.deferDenialAudit,
      });
    } catch (error) {
      if (
        options?.deferDenialAudit &&
        error instanceof CoreClientError &&
        error.status === 409
      ) {
        let reason = error.message;
        try {
          const parsed = JSON.parse(error.body ?? '') as { message?: string };
          if (typeof parsed.message === 'string') {
            reason = parsed.message;
          }
        } catch {
          // Giữ message gốc nếu body không phải JSON.
        }
        throw new WorkflowTransitionDeniedError(reason);
      }
      throw error;
    }
  }

  async suspend(
    id: string,
    caller: Caller,
    reason?: string,
  ): Promise<WorkflowInstance> {
    return this.core.suspendWorkflowInstance(id, caller, reason);
  }

  async revertTransition(
    id: string,
    expectedTo: string,
    caller: Caller,
    reason?: string,
  ): Promise<WorkflowInstance> {
    return this.core.revertWorkflowTransition(id, expectedTo, caller, reason);
  }

  async resume(id: string, caller: Caller): Promise<WorkflowInstance> {
    return this.core.resumeWorkflowInstance(id, caller);
  }

  async terminate(
    id: string,
    caller: Caller,
    reason: string,
  ): Promise<WorkflowInstance> {
    return this.core.terminateWorkflowInstance(id, caller, reason);
  }
}
