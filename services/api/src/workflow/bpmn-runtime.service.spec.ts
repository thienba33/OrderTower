// SPDX-License-Identifier: Apache-2.0
import type { Caller } from '../auth/auth.types';
import { BpmnRuntimeService } from './bpmn-runtime.service';
import { InMemoryBpmnRuntimeStore } from './bpmn-runtime.store';
import { BpmnService } from './bpmn.service';
import { WorkflowService } from './workflow.service';

const CALLER: Caller = {
  userId: 'u-1',
  username: 'demo.dispatcher',
  roles: ['Điều phối viên'],
};

describe('BpmnRuntimeService', () => {
  it('chạy BPMN thật, dừng ở userTask và hoàn thành task', async () => {
    const workflow = new WorkflowService();
    workflow.onModuleInit();
    const runtime = new BpmnRuntimeService(
      new BpmnService(),
      workflow,
      new InMemoryBpmnRuntimeStore(),
    );
    const started = await runtime.start(
      {
        definitionId: 'order-flow',
        version: '1',
        businessKey: 'DH-9101',
      },
      CALLER,
    );
    expect(started.id).toMatch(/^BR-/);
    expect(started.status).toBe('running');
    expect(started.tasks.length).toBeGreaterThan(0);
    const task = started.tasks[0];

    const completed = await runtime.completeTask(
      started.id,
      task.id,
      { approved: true },
    );
    expect(['running', 'completed']).toContain(completed.status);
    expect(completed.tasks.some((item) => item.id === task.id)).toBe(false);
  });
});
