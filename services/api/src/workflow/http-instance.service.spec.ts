// SPDX-License-Identifier: Apache-2.0
import type { Caller } from '../auth/auth.types';
import { CoreClientError } from '../core-client/core-client.service';
import type { CoreClientService } from '../core-client/core-client.service';
import type { TenantContextService } from '../tenant/tenant-context.service';
import { WorkflowTransitionDeniedError } from './instance.types';
import { HttpWorkflowInstanceService } from './http-instance.service';

const caller: Caller = {
  userId: 'u-1',
  username: 'demo.dispatcher',
  roles: ['Điều phối viên'],
};

function makeCore() {
  return {
    startWorkflowInstance: jest.fn(async () => ({ id: 'WF-1' })),
    getWorkflowInstance: jest.fn(async () => ({ id: 'WF-1' })),
    findWorkflowInstance: jest.fn(async () => null),
    listWorkflowInstances: jest.fn(async () => []),
    transitionWorkflowInstance: jest.fn(async () => ({ id: 'WF-1' })),
    suspendWorkflowInstance: jest.fn(async () => ({ id: 'WF-1' })),
    resumeWorkflowInstance: jest.fn(async () => ({ id: 'WF-1' })),
    terminateWorkflowInstance: jest.fn(async () => ({ id: 'WF-1' })),
  };
}

describe('HttpWorkflowInstanceService', () => {
  it('chuyển start/get/find/list/suspend/resume/terminate sang CoreClient', async () => {
    const core = makeCore();
    const service = new HttpWorkflowInstanceService(
      core as unknown as CoreClientService,
      { getTenantId: () => 'tenant-a' } as unknown as TenantContextService,
    );
    await service.start(
      { definitionId: 'order-flow', businessKey: 'DH-1' },
      caller,
      { at: '2026-12-02T00:00:00.000Z' },
    );
    await service.get('WF-1');
    await service.findByBusinessKey('order-flow', 'DH-1');
    await service.list({ status: 'active' });
    await service.suspend('WF-1', caller, 'test');
    await service.resume('WF-1', caller);
    await service.terminate('WF-1', caller, 'test');

    expect(core.startWorkflowInstance).toHaveBeenCalledWith(
      expect.objectContaining({ businessKey: 'DH-1' }),
      caller,
      'tenant-a',
      '2026-12-02T00:00:00.000Z',
    );
    expect(core.getWorkflowInstance).toHaveBeenCalledWith('WF-1', 'tenant-a');
    expect(core.findWorkflowInstance).toHaveBeenCalledWith(
      'order-flow',
      'DH-1',
      'tenant-a',
    );
    expect(core.listWorkflowInstances).toHaveBeenCalledWith(
      { status: 'active' },
      'tenant-a',
    );
    expect(core.suspendWorkflowInstance).toHaveBeenCalledWith(
      'WF-1',
      caller,
      'test',
    );
    expect(core.resumeWorkflowInstance).toHaveBeenCalledWith('WF-1', caller);
    expect(core.terminateWorkflowInstance).toHaveBeenCalledWith(
      'WF-1',
      caller,
      'test',
    );
  });

  it('dịch 409 thành WorkflowTransitionDeniedError khi deferDenialAudit', async () => {
    const core = makeCore();
    core.transitionWorkflowInstance.mockRejectedValueOnce(
      new CoreClientError(409, 'denied', '{"message":"không được chuyển"}'),
    );
    const service = new HttpWorkflowInstanceService(
      core as unknown as CoreClientService,
    );
    await expect(
      service.transition(
        'WF-1',
        { to: 'Đã giao' },
        caller,
        { deferDenialAudit: true },
      ),
    ).rejects.toBeInstanceOf(WorkflowTransitionDeniedError);
  });
});
