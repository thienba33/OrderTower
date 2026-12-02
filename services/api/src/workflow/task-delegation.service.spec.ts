// SPDX-License-Identifier: Apache-2.0
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import { WorkflowInstanceService } from './instance.service';
import { InMemoryWorkflowInstanceStore } from './instance.store';
import { InMemoryWorkflowDelegationStore } from './task-delegation.store';
import { WorkflowDelegationService } from './task-delegation.service';
import { WorkflowTaskService } from './task.service';
import { WorkflowService } from './workflow.service';

const DISPATCHER: Caller = {
  userId: 'u-1',
  username: 'demo.dispatcher',
  roles: ['Điều phối viên'],
};
const TARGET: Caller = {
  userId: 'u-2',
  username: 'demo.dispatcher2',
  roles: ['Điều phối viên'],
};

function build() {
  const workflow = new WorkflowService();
  workflow.onModuleInit();
  const audit = new AuditService();
  const instances = new WorkflowInstanceService(
    workflow,
    audit,
    new InMemoryWorkflowInstanceStore(),
  );
  const store = new InMemoryWorkflowDelegationStore();
  const delegations = new WorkflowDelegationService(
    workflow,
    instances,
    audit,
    store,
  );
  const tasks = new WorkflowTaskService(
    workflow,
    instances,
    undefined,
    undefined,
    delegations,
  );
  return { workflow, audit, instances, delegations, tasks };
}

describe('WorkflowDelegationService', () => {
  it('uỷ quyền task cho người cùng vai và hiện trong task inbox', async () => {
    const { instances, delegations, tasks } = build();
    const instance = await instances.start(
      { definitionId: 'order-flow', businessKey: 'DH-9001' },
      DISPATCHER,
    );
    const delegation = await delegations.delegate(
      instance.id,
      TARGET.username,
      'đi công tác',
      DISPATCHER,
    );
    expect(delegation.state).toBe('Mới tạo');
    expect(await delegations.listMine(TARGET)).toHaveLength(1);

    const targetTasks = await tasks.list(TARGET, {});
    expect(targetTasks).toHaveLength(1);
    expect(targetTasks[0].delegatedFrom).toBe(DISPATCHER.username);
  });

  it('thu hồi uỷ quyền và audit', async () => {
    const { instances, delegations, audit } = build();
    const instance = await instances.start(
      { definitionId: 'order-flow', businessKey: 'DH-9002' },
      DISPATCHER,
    );
    const delegation = await delegations.delegate(
      instance.id,
      TARGET.username,
      'test',
      DISPATCHER,
    );
    const revoked = await delegations.revoke(delegation.id, DISPATCHER);
    expect(revoked.revokedAt).not.toBeNull();
    expect(await delegations.listMine(TARGET)).toEqual([]);
    expect(
      (await audit.getAll()).some(
        (record) => record.action === 'workflow.task.delegation.revoked',
      ),
    ).toBe(true);
  });

  it('từ chối người không có vai xử lý hoặc tự uỷ quyền', async () => {
    const { instances, delegations } = build();
    const instance = await instances.start(
      { definitionId: 'order-flow', businessKey: 'DH-9003' },
      DISPATCHER,
    );
    await expect(
      delegations.delegate(instance.id, TARGET.username, 'x', {
        ...DISPATCHER,
        roles: ['Nhân viên kho'],
      }),
    ).rejects.toThrow('không có vai xử lý');
    await expect(
      delegations.delegate(
        instance.id,
        DISPATCHER.username,
        'x',
        DISPATCHER,
      ),
    ).rejects.toThrow('tự uỷ quyền');
  });
});
