// SPDX-License-Identifier: Apache-2.0
import { WorkflowCompensationScheduler } from './workflow-compensation.scheduler';
import { WorkflowCompensationService } from './workflow-compensation.service';

function buildScheduler(): {
  scheduler: WorkflowCompensationScheduler;
  processDue: jest.Mock;
} {
  const processDue = jest.fn(async () => ({
    processed: 0,
    retried: 0,
    deadLetter: 0,
  }));
  const service = {
    processDue,
  } as unknown as WorkflowCompensationService;
  return {
    scheduler: new WorkflowCompensationScheduler(service),
    processDue,
  };
}

describe('WorkflowCompensationScheduler', () => {
  const original = {
    nodeEnv: process.env.NODE_ENV,
    workflowMode: process.env.WORKFLOW_MODE,
    interval: process.env.WORKFLOW_COMPENSATION_INTERVAL_MS,
  };

  afterEach(() => {
    process.env.NODE_ENV = original.nodeEnv;
    if (original.workflowMode === undefined) {
      delete process.env.WORKFLOW_MODE;
    } else {
      process.env.WORKFLOW_MODE = original.workflowMode;
    }
    if (original.interval === undefined) {
      delete process.env.WORKFLOW_COMPENSATION_INTERVAL_MS;
    } else {
      process.env.WORKFLOW_COMPENSATION_INTERVAL_MS = original.interval;
    }
  });

  it('không chạy ở chế độ direct', () => {
    process.env.NODE_ENV = 'production';
    process.env.WORKFLOW_MODE = 'direct';
    const { scheduler, processDue } = buildScheduler();
    scheduler.onModuleInit();
    expect(processDue).not.toHaveBeenCalled();
    scheduler.onModuleDestroy();
  });

  it('chạy ngay một lượt khi OMS bật http', async () => {
    process.env.NODE_ENV = 'production';
    process.env.WORKFLOW_MODE = 'http';
    process.env.WORKFLOW_COMPENSATION_INTERVAL_MS = '1000';
    const { scheduler, processDue } = buildScheduler();
    scheduler.onModuleInit();
    await Promise.resolve();
    await Promise.resolve();
    expect(processDue).toHaveBeenCalledWith(20);
    scheduler.onModuleDestroy();
  });

  it('từ chối interval quá nhỏ', () => {
    process.env.NODE_ENV = 'production';
    process.env.WORKFLOW_MODE = 'http';
    process.env.WORKFLOW_COMPENSATION_INTERVAL_MS = '10';
    const { scheduler } = buildScheduler();
    expect(() => scheduler.onModuleInit()).toThrow(
      'WORKFLOW_COMPENSATION_INTERVAL_MS',
    );
  });
});
