// SPDX-License-Identifier: Apache-2.0
import type { Caller } from '../auth/auth.types';
import type { CoreClientService } from '../core-client/core-client.service';
import type { TenantContextService } from '../tenant/tenant-context.service';
import { HttpStorageService } from './http-storage.service';

const caller: Caller = {
  userId: 'u-1',
  username: 'demo.dispatcher',
  roles: ['Điều phối viên'],
};

function makeCore() {
  return {
    uploadFile: jest.fn(async () => ({ id: 'F-1001' })),
    listFiles: jest.fn(async () => []),
    getFile: jest.fn(async () => ({ id: 'F-1001' })),
    fileContent: jest.fn(async () => ({
      file: { id: 'F-1001' },
      body: Buffer.from('abc'),
    })),
    deleteFile: jest.fn(async () => ({ id: 'F-1001', status: 'deleted' })),
    getProofPhoto: jest.fn(async () => ({ id: 'F-1001' })),
  };
}

describe('HttpStorageService', () => {
  it('chuyển upload/list/get/content/delete sang CoreClient', async () => {
    const core = makeCore();
    const service = new HttpStorageService(
      core as unknown as CoreClientService,
      { getTenantId: () => 'tenant-a' } as unknown as TenantContextService,
    );
    const input = {
      buffer: Buffer.from('abc'),
      originalName: 'a.png',
      mime: 'image/png',
      size: 3,
      kind: 'proof_photo' as const,
      orderId: 'DH-1',
    };
    await service.upload(input, caller);
    await service.listForCaller({ orderId: 'DH-1' }, caller);
    await service.getForCaller('F-1001', caller);
    await service.contentForCaller('F-1001', caller);
    await service.delete('F-1001', 'test', caller);

    expect(core.uploadFile).toHaveBeenCalledWith(input, caller, 'tenant-a');
    expect(core.listFiles).toHaveBeenCalledWith({ orderId: 'DH-1' }, caller);
    expect(core.getFile).toHaveBeenCalledWith('F-1001', caller);
    expect(core.fileContent).toHaveBeenCalledWith('F-1001', caller);
    expect(core.deleteFile).toHaveBeenCalledWith('F-1001', 'test', caller);
  });

  it('lấy proof photo theo order qua CoreClient', async () => {
    const core = makeCore();
    const service = new HttpStorageService(
      core as unknown as CoreClientService,
      { getTenantId: () => 'tenant-a' } as unknown as TenantContextService,
    );
    await service.getProofPhotoForOrder('F-1001', 'DH-1');
    expect(core.getProofPhoto).toHaveBeenCalledWith(
      'F-1001',
      'DH-1',
      'tenant-a',
    );
  });
});
