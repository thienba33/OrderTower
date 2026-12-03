// SPDX-License-Identifier: Apache-2.0
import type { Caller } from '../auth/auth.types';
import type { CoreClientService } from '../core-client/core-client.service';
import type { TenantContextService } from '../tenant/tenant-context.service';
import { HttpApprovalsService } from './http-approvals.service';

const caller: Caller = {
  userId: 'u-1',
  username: 'demo.dispatcher',
  roles: ['Điều phối viên'],
};

function makeCore() {
  return {
    requestApproval: jest.fn(async () => ({ id: 'AP-1001' })),
    getApproval: jest.fn(async () => ({ id: 'AP-1001' })),
    listApprovals: jest.fn(async () => []),
    approveApproval: jest.fn(async () => ({ id: 'AP-1001' })),
    rejectApproval: jest.fn(async () => ({ id: 'AP-1001' })),
    markApprovalApplied: jest.fn(async () => ({ id: 'AP-1001' })),
  };
}

describe('HttpApprovalsService', () => {
  it('chuyển request/get/list/decide sang CoreClient', async () => {
    const core = makeCore();
    const service = new HttpApprovalsService(
      core as unknown as CoreClientService,
      { getTenantId: () => 'tenant-a' } as unknown as TenantContextService,
    );
    await service.request(
      { type: 'order.edit.closed', subjectId: 'DH-1', reason: 'test' },
      caller,
    );
    await service.get('AP-1001');
    await service.list({ status: 'pending' });
    await service.approve('AP-1001', caller, 'ok');
    await service.reject('AP-1001', caller, 'no');
    await service.markApplied('AP-1001', caller);

    expect(core.requestApproval).toHaveBeenCalledWith(
      expect.objectContaining({ subjectId: 'DH-1' }),
      caller,
      'tenant-a',
    );
    expect(core.getApproval).toHaveBeenCalledWith('AP-1001', 'tenant-a');
    expect(core.listApprovals).toHaveBeenCalledWith(
      { status: 'pending' },
      'tenant-a',
    );
    expect(core.approveApproval).toHaveBeenCalledWith(
      'AP-1001',
      caller,
      'ok',
    );
    expect(core.rejectApproval).toHaveBeenCalledWith(
      'AP-1001',
      caller,
      'no',
    );
    expect(core.markApprovalApplied).toHaveBeenCalledWith('AP-1001', caller);
  });
});
