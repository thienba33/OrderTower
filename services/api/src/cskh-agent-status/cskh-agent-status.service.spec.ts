// SPDX-License-Identifier: Apache-2.0
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import { CskhAgentStatusService } from './cskh-agent-status.service';
import { InMemoryCskhAgentStatusStore } from './cskh-agent-status.store';

const CSKH_LAN: Caller = {
  userId: 'user-lan',
  username: 'lan',
  roles: ['Nhân viên chăm sóc khách hàng'],
};
const DISPATCHER: Caller = {
  userId: 'user-son',
  username: 'son',
  roles: ['Điều phối viên'],
};

function buildService(): {
  service: CskhAgentStatusService;
  audit: AuditService;
} {
  const audit = new AuditService();
  const service = new CskhAgentStatusService(
    audit,
    new InMemoryCskhAgentStatusStore(),
  );
  return { service, audit };
}

async function actionCount(
  audit: AuditService,
  action: string,
): Promise<number> {
  const records = await audit.getAll();
  return records.filter((record) => record.action === action).length;
}

describe('CskhAgentStatusService', () => {
  it('chưa có dòng thì mặc định Sẵn sàng', async () => {
    const { service } = buildService();
    expect(await service.getStatus('lan')).toBe('Sẵn sàng');
    expect(await service.getOwn(CSKH_LAN)).toEqual({
      username: 'lan',
      status: 'Sẵn sàng',
    });
  });

  it('CSKH đổi được trạng thái của mình, ghi audit changed', async () => {
    const { service, audit } = buildService();
    const saved = await service.setOwnStatus(CSKH_LAN, 'Tạm dừng');
    expect(saved).toMatchObject({ username: 'lan', status: 'Tạm dừng' });
    expect(await service.getStatus('lan')).toBe('Tạm dừng');
    expect(await actionCount(audit, 'cskh-agent-status.changed')).toBe(1);
  });

  it('vai không phải CSKH thì bị chặn đổi trạng thái', async () => {
    const { service, audit } = buildService();
    await expect(
      service.setOwnStatus(DISPATCHER, 'Tạm dừng'),
    ).rejects.toThrow(
      'Đổi trạng thái nhận cuộc gọi cần vai Nhân viên chăm sóc khách hàng',
    );
    expect(await service.getStatus('son')).toBe('Sẵn sàng');
    expect(await actionCount(audit, 'cskh-agent-status.changed')).toBe(0);
  });

  it('trạng thái lạ thì báo 400', async () => {
    const { service } = buildService();
    await expect(
      service.setOwnStatus(CSKH_LAN, 'Đang nghỉ'),
    ).rejects.toThrow(
      'Trạng thái nhận cuộc gọi chỉ là "Sẵn sàng", "Đang gọi" hoặc "Tạm dừng"',
    );
    expect(await service.getStatus('lan')).toBe('Sẵn sàng');
  });

  it('markCalling: Sẵn sàng thành Đang gọi; Tạm dừng giữ nguyên; Đang gọi giữ nguyên', async () => {
    const { service, audit } = buildService();
    await service.markCalling('lan', CSKH_LAN);
    expect(await service.getStatus('lan')).toBe('Đang gọi');
    expect(await actionCount(audit, 'cskh-agent-status.calling')).toBe(1);
    await service.markCalling('lan', CSKH_LAN);
    expect(await service.getStatus('lan')).toBe('Đang gọi');
    expect(await actionCount(audit, 'cskh-agent-status.calling')).toBe(1);
    await service.setOwnStatus(CSKH_LAN, 'Tạm dừng');
    await service.markCalling('lan', CSKH_LAN);
    expect(await service.getStatus('lan')).toBe('Tạm dừng');
    expect(await actionCount(audit, 'cskh-agent-status.calling')).toBe(1);
  });

  it('returnToReady: Đang gọi về Sẵn sàng; Tạm dừng giữ nguyên; Sẵn sàng giữ nguyên', async () => {
    const { service, audit } = buildService();
    await service.markCalling('lan', CSKH_LAN);
    await service.returnToReady('lan', CSKH_LAN);
    expect(await service.getStatus('lan')).toBe('Sẵn sàng');
    expect(await actionCount(audit, 'cskh-agent-status.ready')).toBe(1);
    await service.returnToReady('lan', CSKH_LAN);
    expect(await actionCount(audit, 'cskh-agent-status.ready')).toBe(1);
    await service.setOwnStatus(CSKH_LAN, 'Tạm dừng');
    await service.returnToReady('lan', CSKH_LAN);
    expect(await service.getStatus('lan')).toBe('Tạm dừng');
    expect(await actionCount(audit, 'cskh-agent-status.ready')).toBe(1);
  });
});
