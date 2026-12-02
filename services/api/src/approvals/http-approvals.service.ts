// SPDX-License-Identifier: Apache-2.0
import { Injectable, Optional } from '@nestjs/common';
import type { Caller } from '../auth/auth.types';
import { CoreClientService } from '../core-client/core-client.service';
import { TenantContextService } from '../tenant/tenant-context.service';
import type {
  Approval,
  ApprovalStatus,
  RequestApprovalInput,
} from './approval.types';

// ApprovalService cho OMS: mọi thao tác qua core-api bằng internal token.
@Injectable()
export class HttpApprovalsService {
  constructor(
    private readonly core: CoreClientService,
    @Optional() private readonly tenant?: TenantContextService,
  ) {}

  async request(
    input: RequestApprovalInput,
    caller: Caller,
  ): Promise<Approval> {
    return this.core.requestApproval(
      input,
      caller,
      caller.tenantId ?? this.tenant?.getTenantId(),
    );
  }

  async get(id: string): Promise<Approval> {
    return this.core.getApproval(id, this.tenant?.getTenantId());
  }

  async list(filters: {
    type?: string;
    subjectId?: string;
    status?: ApprovalStatus;
    requestedBy?: string;
  }): Promise<Approval[]> {
    return this.core.listApprovals(filters, this.tenant?.getTenantId());
  }

  async approve(
    id: string,
    caller: Caller,
    reason?: string,
  ): Promise<Approval> {
    return this.core.approveApproval(id, caller, reason);
  }

  async reject(
    id: string,
    caller: Caller,
    reason: string,
  ): Promise<Approval> {
    return this.core.rejectApproval(id, caller, reason);
  }

  async markApplied(id: string, caller: Caller): Promise<Approval> {
    return this.core.markApprovalApplied(id, caller);
  }
}
