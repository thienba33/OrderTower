// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from 'node:fs';
import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Agent, fetch as undiciFetch } from 'undici';
import type { NewAuditRecord } from '../audit/audit.types';
import type {
  AuditRecord,
  AuditSearchFilters,
  AuditSearchResult,
  AuditVerifyResult,
} from '../audit/audit.types';
import type {
  Approval,
  ApprovalStatus,
  RequestApprovalInput,
} from '../approvals/approval.types';
import type { Caller } from '../auth/auth.types';
import type {
  FileDownloadUrl,
  FileFilters,
  StoredFile,
  UploadFileInput,
} from '../storage/storage.types';
import type {
  NewNotification,
  Notification,
  NotificationFilters,
  NotificationList,
  NotificationPage,
} from '../notifications/notification.types';

import type {
  StartInstanceInput,
  TransitionInstanceInput,
  WorkflowInstance,
  WorkflowInstanceStatus,
} from '../workflow/instance.types';

export class CoreClientError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly body?: string,
  ) {
    super(message);
    this.name = 'CoreClientError';
  }
}

export interface CoreAuditIngest extends NewAuditRecord {
  // OMS dùng id âm để tránh trùng source_event_id với outbox nội bộ core.
  sourceEventId: number;
}

// Client HTTP tối thiểu từ OMS sang core-api cho các nghiệp vụ Tier 1.
// Hiện chỉ có audit ingest; workflow/approval/storage sẽ chuyển dần.
@Injectable()
export class CoreClientService implements OnModuleDestroy {
  private readonly baseUrl = (
    process.env.CORE_API_URL ?? 'http://core-api:3001/api'
  ).replace(/\/+$/, '');
  private readonly token = (process.env.INTERNAL_API_TOKEN ?? '').trim();
  // mTLS tới core-api khi có CA/cert/key nội bộ; không cấu hình thì dùng HTTP.
  private readonly dispatcher?: Agent;

  constructor() {
    const caFile = process.env.CORE_API_TLS_CA_FILE;
    const certFile = process.env.CORE_API_TLS_CERT_FILE;
    const keyFile = process.env.CORE_API_TLS_KEY_FILE;
    if (caFile || certFile || keyFile) {
      this.dispatcher = new Agent({
        connect: {
          ...(caFile ? { ca: readFileSync(caFile) } : {}),
          ...(certFile ? { cert: readFileSync(certFile) } : {}),
          ...(keyFile ? { key: readFileSync(keyFile) } : {}),
          rejectUnauthorized:
            process.env.CORE_API_TLS_REJECT_UNAUTHORIZED !== 'false',
        },
      });
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.dispatcher?.close();
  }

  async ingestAudit(input: CoreAuditIngest): Promise<void> {
    await this.postInternal('/audit/ingest', input);
  }

  async listAudit(): Promise<AuditRecord[]> {
    return this.postInternal<AuditRecord[]>('/audit/internal/list', {});
  }

  async searchAudit(
    filters: AuditSearchFilters,
  ): Promise<AuditSearchResult> {
    return this.postInternal<AuditSearchResult>(
      '/audit/internal/search',
      filters,
    );
  }

  async verifyAudit(): Promise<AuditVerifyResult> {
    return this.postInternal<AuditVerifyResult>('/audit/internal/verify', {});
  }

  async createNotification(
    input: NewNotification,
    tenantId?: string,
  ): Promise<Notification | null> {
    return this.postInternal<Notification | null>(
      '/notifications/internal/ingest',
      { ...input, tenantId },
    );
  }

  async listNotifications(
    caller: Caller,
    filters: NotificationFilters,
  ): Promise<NotificationList> {
    return this.postInternal<NotificationList>(
      '/notifications/internal/list',
      { caller, filters },
    );
  }

  async listAllNotifications(
    limit?: number,
    offset?: number,
  ): Promise<NotificationPage> {
    return this.postInternal<NotificationPage>(
      '/notifications/internal/all',
      { limit, offset },
    );
  }

  async markNotificationRead(
    caller: Caller,
    id: number,
  ): Promise<Notification> {
    return this.postInternal<Notification>('/notifications/internal/read', {
      caller,
      id,
    });
  }

  async markAllNotificationsRead(
    caller: Caller,
  ): Promise<{ updated: number }> {
    return this.postInternal<{ updated: number }>(
      '/notifications/internal/read-all',
      { caller },
    );
  }

  async requestApproval(
    input: RequestApprovalInput,
    caller: Caller,
    tenantId?: string,
  ): Promise<Approval> {
    return this.postInternal<Approval>('/approvals/internal/request', {
      input,
      caller,
      tenantId,
    });
  }

  async getApproval(id: string, tenantId?: string): Promise<Approval> {
    return this.postInternal<Approval>('/approvals/internal/get', {
      id,
      tenantId,
    });
  }

  async listApprovals(
    filters: {
      type?: string;
      subjectId?: string;
      status?: ApprovalStatus;
      requestedBy?: string;
    },
    tenantId?: string,
  ): Promise<Approval[]> {
    return this.postInternal<Approval[]>('/approvals/internal/list', {
      filters,
      tenantId,
    });
  }

  async approveApproval(
    id: string,
    caller: Caller,
    reason?: string,
  ): Promise<Approval> {
    return this.postInternal<Approval>('/approvals/internal/approve', {
      id,
      caller,
      reason,
    });
  }

  async rejectApproval(
    id: string,
    caller: Caller,
    reason: string,
  ): Promise<Approval> {
    return this.postInternal<Approval>('/approvals/internal/reject', {
      id,
      caller,
      reason,
    });
  }

  async markApprovalApplied(id: string, caller: Caller): Promise<Approval> {
    return this.postInternal<Approval>('/approvals/internal/mark-applied', {
      id,
      caller,
    });
  }

  async uploadFile(
    input: UploadFileInput,
    caller: Caller,
    tenantId?: string,
  ): Promise<StoredFile> {
    return this.postInternal<StoredFile>('/files/internal/upload', {
      input: {
        ...input,
        bufferBase64: input.buffer.toString('base64'),
        buffer: undefined,
      },
      caller,
      tenantId,
    });
  }

  async listFiles(
    filters: FileFilters,
    caller: Caller,
  ): Promise<StoredFile[]> {
    return this.postInternal<StoredFile[]>('/files/internal/list', {
      filters,
      caller,
    });
  }

  async getFile(id: string, caller: Caller): Promise<StoredFile> {
    return this.postInternal<StoredFile>('/files/internal/get', {
      id,
      caller,
    });
  }

  async fileContent(
    id: string,
    caller: Caller,
  ): Promise<{ file: StoredFile; body: Buffer }> {
    const result = await this.postInternal<{
      file: StoredFile;
      bodyBase64: string;
    }>('/files/internal/content', { id, caller });
    return { file: result.file, body: Buffer.from(result.bodyBase64, 'base64') };
  }

  async fileDownloadUrl(
    id: string,
    caller: Caller,
    expiresSeconds?: number,
  ): Promise<FileDownloadUrl> {
    return this.postInternal<FileDownloadUrl>('/files/internal/download-url', {
      id,
      caller,
      ...(expiresSeconds !== undefined ? { expiresSeconds } : {}),
    });
  }

  async deleteFile(
    id: string,
    reason: string,
    caller: Caller,
  ): Promise<StoredFile> {
    return this.postInternal<StoredFile>('/files/internal/delete', {
      id,
      reason,
      caller,
    });
  }

  async getProofPhoto(
    fileId: string,
    orderId: string,
    tenantId?: string,
  ): Promise<StoredFile> {
    return this.postInternal<StoredFile>('/files/internal/proof-photo', {
      fileId,
      orderId,
      tenantId,
    });
  }

  async startWorkflowInstance(
    input: StartInstanceInput,
    caller: Caller,
    tenantId?: string,
    at?: string,
  ): Promise<WorkflowInstance> {
    return this.postInternal<WorkflowInstance>(
      '/workflow/internal/instances/start',
      { input, caller, tenantId, at },
    );
  }

  async getWorkflowInstance(
    id: string,
    tenantId?: string,
  ): Promise<WorkflowInstance> {
    return this.postInternal<WorkflowInstance>(
      '/workflow/internal/instances/get',
      { id, tenantId },
    );
  }

  async findWorkflowInstance(
    definitionId: string,
    businessKey: string,
    tenantId?: string,
  ): Promise<WorkflowInstance | null> {
    return this.postInternal<WorkflowInstance | null>(
      '/workflow/internal/instances/find',
      { definitionId, businessKey, tenantId },
    );
  }

  async listWorkflowInstances(
    filters: {
      definitionId?: string;
      businessKey?: string;
      status?: WorkflowInstanceStatus;
    },
    tenantId?: string,
  ): Promise<WorkflowInstance[]> {
    return this.postInternal<WorkflowInstance[]>(
      '/workflow/internal/instances/list',
      { filters, tenantId },
    );
  }

  async transitionWorkflowInstance(
    id: string,
    input: TransitionInstanceInput,
    caller: Caller,
    options?: {
      skipRoleCheck?: boolean;
      at?: string;
      deferDenialAudit?: boolean;
    },
  ): Promise<WorkflowInstance> {
    return this.postInternal<WorkflowInstance>(
      '/workflow/internal/instances/transition',
      { id, input, caller, ...options },
    );
  }

  async suspendWorkflowInstance(
    id: string,
    caller: Caller,
    reason?: string,
  ): Promise<WorkflowInstance> {
    return this.postInternal<WorkflowInstance>(
      '/workflow/internal/instances/suspend',
      { id, caller, reason },
    );
  }

  async revertWorkflowTransition(
    id: string,
    expectedTo: string,
    caller: Caller,
    reason?: string,
  ): Promise<WorkflowInstance> {
    return this.postInternal<WorkflowInstance>(
      '/workflow/internal/instances/revert',
      { id, expectedTo, caller, reason },
    );
  }

  async resumeWorkflowInstance(
    id: string,
    caller: Caller,
  ): Promise<WorkflowInstance> {
    return this.postInternal<WorkflowInstance>(
      '/workflow/internal/instances/resume',
      { id, caller },
    );
  }

  async terminateWorkflowInstance(
    id: string,
    caller: Caller,
    reason: string,
  ): Promise<WorkflowInstance> {
    return this.postInternal<WorkflowInstance>(
      '/workflow/internal/instances/terminate',
      { id, caller, reason },
    );
  }

  async listWorkflowVersions(): Promise<Record<string, string>> {
    return this.postInternal<Record<string, string>>(
      '/workflow/internal/instances/versions/list',
      {},
    );
  }

  async setWorkflowVersion(
    definitionId: string,
    version: string,
    updatedBy: string,
  ): Promise<void> {
    await this.postInternal<{ ok: true }>(
      '/workflow/internal/instances/versions/set',
      { definitionId, version, updatedBy },
    );
  }

  private async postInternal<T>(path: string, body: unknown): Promise<T> {
    if (!this.token) {
      throw new Error('Thiếu INTERNAL_API_TOKEN để gọi core-api.');
    }
    const options = {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-internal-token': this.token,
      },
      body: JSON.stringify(body),
      // 30 giay thay vi 5 giay: luc khoi dong lanh (seed 112 don lich su +
      // Keycloak dang nap realm) core-api co the tra loi cham hon 5 giay;
      // chuyen trang thai binh thuong chi mat duoi 1 giay.
      signal: AbortSignal.timeout(30000),
    };
    const response = this.dispatcher
      ? await undiciFetch(`${this.baseUrl}${path}`, {
          ...options,
          dispatcher: this.dispatcher,
        })
      : await fetch(`${this.baseUrl}${path}`, options);
    if (!response.ok) {
      const responseBody = await response.text().catch(() => '');
      throw new CoreClientError(
        response.status,
        `core ${path} trả ${response.status}${
          responseBody ? `: ${responseBody.slice(0, 200)}` : ''
        }`,
        responseBody,
      );
    }
    const text = await response.text();
    return (text ? JSON.parse(text) : null) as T;
  }
}
