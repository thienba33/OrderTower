// SPDX-License-Identifier: Apache-2.0
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import type { Queryable } from '../db/db.types';
import { WorkflowInstanceService } from './instance.service';
import {
  InMemoryWorkflowCompensationStore,
  WORKFLOW_COMPENSATION_STORE,
  type WorkflowCompensationStore,
} from './workflow-compensation.store';
import type {
  NewWorkflowCompensation,
  WorkflowCompensation,
  WorkflowCompensationAction,
  WorkflowCompensationPayload,
  WorkflowCompensationRunResult,
} from './workflow-compensation.types';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 200;

function assertNonEmpty(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BadRequestException(`${field} phải là chuỗi không rỗng.`);
  }
  return value.trim();
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Lỗi 404/409 nghĩa là instance đã biến mất hoặc đã ở trạng thái đích:
// retry không làm thay đổi kết quả, nên đánh dấu đã xử lý thay vì kẹt hàng đợi.
function isTerminalCompensationError(error: unknown): boolean {
  const withStatus = error as {
    status?: unknown;
    getStatus?: () => unknown;
  };
  const raw =
    typeof withStatus.getStatus === 'function'
      ? withStatus.getStatus()
      : withStatus.status;
  return raw === 404 || raw === 409;
}

@Injectable()
export class WorkflowCompensationService {
  private readonly logger = new Logger(WorkflowCompensationService.name);

  constructor(
    @Optional()
    @Inject(WORKFLOW_COMPENSATION_STORE)
    private readonly store: WorkflowCompensationStore = new InMemoryWorkflowCompensationStore(),
    @Optional()
    private readonly instances?: WorkflowInstanceService,
  ) {}

  // Ghi compensation bền vững. Khi đang trong transaction order, phải gọi
  // KHÔNG kèm client: transaction sắp rollback sẽ cuốn cả bản ghi này theo.
  async enqueue(
    action: WorkflowCompensationAction,
    payload: WorkflowCompensationPayload,
    client?: Queryable,
  ): Promise<WorkflowCompensation> {
    const input: NewWorkflowCompensation = {
      action: this.assertAction(action),
      payload: this.assertPayload(action, payload),
    };
    return this.store.enqueue(input, client);
  }

  // Xử lý các bản ghi đến hạn. Mỗi bản ghi lỗi tạm thời được hẹn retry với
  // backoff; quá max_attempts thì chuyển dead để không chặn hàng đợi.
  async processDue(limit = DEFAULT_LIMIT): Promise<WorkflowCompensationRunResult> {
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      throw new BadRequestException(
        `limit phải là số nguyên từ 1 đến ${MAX_LIMIT}.`,
      );
    }
    if (!this.instances) {
      throw new Error(
        'WorkflowCompensationService thiếu WorkflowInstanceService để xử lý.',
      );
    }
    const pending = await this.store.listDuePending(limit);
    const result: WorkflowCompensationRunResult = {
      processed: 0,
      retried: 0,
      deadLetter: 0,
    };
    for (const record of pending) {
      try {
        await this.execute(record);
        await this.store.markProcessed(record.id);
        result.processed += 1;
      } catch (error) {
        const message = errorMessage(error);
        if (isTerminalCompensationError(error)) {
          await this.store.markProcessed(record.id);
          result.processed += 1;
          this.logger.warn(
            `Bù trừ #${record.id} ${record.action} ${record.payload.instanceId} ` +
              `không cần retry: ${message}`,
          );
          continue;
        }
        const outcome = await this.store.markFailed(record.id, message);
        if (outcome === 'retry') {
          result.retried += 1;
        } else {
          result.deadLetter += 1;
        }
        this.logger.error(
          `Bù trừ #${record.id} ${record.action} ${record.payload.instanceId} lỗi: ${message}`,
        );
      }
    }
    return result;
  }

  private async execute(record: WorkflowCompensation): Promise<void> {
    if (!this.instances) {
      throw new Error('Thiếu WorkflowInstanceService.');
    }
    const { instanceId, caller, reason, expectedTo } = record.payload;
    if (record.action === 'terminate') {
      await this.instances.terminate(instanceId, caller, reason);
      return;
    }
    await this.instances.revertTransition(
      instanceId,
      assertNonEmpty(expectedTo, 'expectedTo'),
      caller,
      reason,
    );
  }

  private assertAction(
    action: WorkflowCompensationAction,
  ): WorkflowCompensationAction {
    if (action !== 'terminate' && action !== 'revert') {
      throw new BadRequestException(
        `action phải là "terminate" hoặc "revert".`,
      );
    }
    return action;
  }

  private assertPayload(
    action: WorkflowCompensationAction,
    payload: WorkflowCompensationPayload,
  ): WorkflowCompensationPayload {
    if (!payload || typeof payload !== 'object') {
      throw new BadRequestException('payload phải là 1 object.');
    }
    const instanceId = assertNonEmpty(payload.instanceId, 'instanceId');
    const reason = assertNonEmpty(payload.reason, 'reason');
    if (!payload.caller || typeof payload.caller !== 'object') {
      throw new BadRequestException('caller là bắt buộc.');
    }
    assertNonEmpty(payload.caller.username, 'caller.username');
    if (!Array.isArray(payload.caller.roles)) {
      throw new BadRequestException('caller.roles phải là mảng.');
    }
    const normalized: WorkflowCompensationPayload = {
      instanceId,
      caller: payload.caller,
      reason,
    };
    if (action === 'revert') {
      normalized.expectedTo = assertNonEmpty(
        payload.expectedTo,
        'expectedTo',
      );
    }
    return normalized;
  }
}
