// SPDX-License-Identifier: Apache-2.0
import type { Caller } from '../auth/auth.types';
import { WorkflowInstanceService } from './instance.service';
import {
  InMemoryWorkflowCompensationStore,
} from './workflow-compensation.store';
import { WorkflowCompensationService } from './workflow-compensation.service';
import type { WorkflowCompensationPayload } from './workflow-compensation.types';

const CALLER: Caller = {
  userId: 'user-son',
  username: 'son',
  roles: ['Điều phối viên'],
  tenantId: 'default',
};

function payload(
  overrides: Partial<WorkflowCompensationPayload> = {},
): WorkflowCompensationPayload {
  return {
    instanceId: 'WF-2001',
    caller: CALLER,
    reason: 'OMS order transaction failed',
    ...overrides,
  };
}

function buildService(): {
  service: WorkflowCompensationService;
  store: InMemoryWorkflowCompensationStore;
  instances: {
    terminate: jest.Mock;
    revertTransition: jest.Mock;
  };
} {
  const store = new InMemoryWorkflowCompensationStore();
  const instances = {
    terminate: jest.fn(async () => ({})),
    revertTransition: jest.fn(async () => ({})),
  };
  const service = new WorkflowCompensationService(
    store,
    instances as unknown as WorkflowInstanceService,
  );
  return { service, store, instances };
}

describe('WorkflowCompensationService', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('ghi terminate rồi xử lý đúng một lần, idempotent', async () => {
    const { service, instances } = buildService();
    const record = await service.enqueue('terminate', payload());
    expect(record.status).toBe('pending');
    expect(record.tenantId).toBe('default');

    const first = await service.processDue();
    expect(first).toEqual({ processed: 1, retried: 0, deadLetter: 0 });
    expect(instances.terminate).toHaveBeenCalledWith(
      'WF-2001',
      CALLER,
      'OMS order transaction failed',
    );

    const second = await service.processDue();
    expect(second).toEqual({ processed: 0, retried: 0, deadLetter: 0 });
    expect(instances.terminate).toHaveBeenCalledTimes(1);
  });

  it('revert chuyển đúng expectedTo và coi 409 là đã xử lý', async () => {
    const { service, instances } = buildService();
    instances.revertTransition.mockRejectedValueOnce(
      Object.assign(new Error('đã ở trạng thái đích'), { status: 409 }),
    );
    await service.enqueue(
      'revert',
      payload({ expectedTo: 'Đã kiểm tra' }),
    );

    const result = await service.processDue();
    expect(result).toEqual({ processed: 1, retried: 0, deadLetter: 0 });
    expect(instances.revertTransition).toHaveBeenCalledWith(
      'WF-2001',
      'Đã kiểm tra',
      CALLER,
      'OMS order transaction failed',
    );
  });

  it('lỗi tạm thời được hẹn retry rồi xử lý tiếp', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    const { service, instances } = buildService();
    instances.terminate.mockRejectedValueOnce(new Error('core timeout'));
    await service.enqueue('terminate', payload());

    const first = await service.processDue();
    expect(first).toEqual({ processed: 0, retried: 1, deadLetter: 0 });

    jest.setSystemTime(new Date('2026-01-01T00:00:11.000Z'));
    const second = await service.processDue();
    expect(second).toEqual({ processed: 1, retried: 0, deadLetter: 0 });
    expect(instances.terminate).toHaveBeenCalledTimes(2);
  });

  it('quá max_attempts thì chuyển dead và dừng retry', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    const { service, store, instances } = buildService();
    instances.terminate.mockRejectedValue(new Error('core down'));
    await store.enqueue({
      action: 'terminate',
      payload: payload(),
      maxAttempts: 2,
    });

    const first = await service.processDue();
    expect(first).toEqual({ processed: 0, retried: 1, deadLetter: 0 });

    jest.setSystemTime(new Date('2026-01-01T00:00:11.000Z'));
    const second = await service.processDue();
    expect(second).toEqual({ processed: 0, retried: 0, deadLetter: 1 });

    jest.setSystemTime(new Date('2026-01-01T00:10:00.000Z'));
    const third = await service.processDue();
    expect(third).toEqual({ processed: 0, retried: 0, deadLetter: 0 });
  });

  it('từ chối action/payload không hợp lệ', async () => {
    const { service } = buildService();
    await expect(
      service.enqueue('unknown' as never, payload()),
    ).rejects.toThrow('action phải là');
    await expect(
      service.enqueue('terminate', payload({ instanceId: ' ' })),
    ).rejects.toThrow('instanceId phải là');
    await expect(
      service.enqueue('revert', payload()),
    ).rejects.toThrow('expectedTo phải là');
    await expect(service.processDue(0)).rejects.toThrow('limit phải là');
  });
});
