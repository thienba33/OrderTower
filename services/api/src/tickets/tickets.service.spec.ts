// SPDX-License-Identifier: Apache-2.0
import { NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import type { OrdersService } from '../orders/orders.service';
import type { ShipmentsService } from '../shipments/shipment.service';
import { TicketsService, computeTicketKpis } from './tickets.service';
import { InMemoryTicketStore } from './tickets.store';
import type { CreateTicketInput, Ticket } from './tickets.types';

const CSKH: Caller = {
  userId: 'cskh-1',
  username: 'demo.customer-service',
  roles: ['Nhân viên chăm sóc khách hàng'],
};
const MANAGER: Caller = {
  userId: 'manager-1',
  username: 'demo.manager',
  roles: ['Quản lý'],
};
const ADMIN: Caller = {
  userId: 'admin-1',
  username: 'demo.admin',
  roles: ['Quản trị viên'],
};
const DISPATCHER: Caller = {
  userId: 'dispatcher-1',
  username: 'demo.dispatcher',
  roles: ['Điều phối viên'],
};

async function buildService(): Promise<TicketsService> {
  const audit = new AuditService();
  const service = new TicketsService(audit);
  await service.onModuleInit();
  return service;
}

async function buildServiceWithEmptyStore(): Promise<TicketsService> {
  const audit = new AuditService();
  const service = new TicketsService(audit, new InMemoryTicketStore());
  return service;
}

// Service có stub đơn hàng/shipment để test đường áp ticket: stub đơn
// trả về trạng thái cho trước, stub shipment ghi lại lời gọi hủy.
async function buildServiceWithStubs(orderState: string): Promise<{
  service: TicketsService;
  orders: {
    findOne: jest.Mock;
    applyTicketDecision: jest.Mock;
  };
  shipments: { cancelForOrder: jest.Mock };
}> {
  const audit = new AuditService();
  const orders = {
    findOne: jest.fn(async (id: string) => ({ id, state: orderState })),
    applyTicketDecision: jest.fn(async () => ({})),
  };
  const shipments = {
    cancelForOrder: jest.fn(async () => []),
  };
  const service = new TicketsService(
    audit,
    new InMemoryTicketStore(),
    orders as unknown as OrdersService,
    shipments as unknown as ShipmentsService,
  );
  await service.onModuleInit();
  return { service, orders, shipments };
}

function createInput(overrides: Partial<CreateTicketInput> = {}): CreateTicketInput {
  return {
    customer: 'KH-100',
    orderId: 'DH-2001',
    type: 'Hỏi sản phẩm',
    channel: 'Chat',
    content: 'Hỏi giá sỉ 10 chai NM-25.',
    ...overrides,
  };
}

describe('TicketsService', () => {
  it('seed nạp đủ 16 dòng mẫu đóng băng khi bảng còn trống', async () => {
    const service = await buildService();
    const tickets = await service.list();
    expect(tickets).toHaveLength(16);
    const ids = tickets.map((ticket) => ticket.id).sort();
    expect(ids[0]).toBe('YC-018');
    expect(ids[15]).toBe('YC-033');
  });

  it('lọc đúng 5 trạng thái: Mới 4, Đang xử lý 4, Chờ khách 3, Đã đóng 3, Chờ duyệt 2', async () => {
    const service = await buildService();
    expect((await service.list({ status: 'Mới' })).length).toBe(4);
    expect((await service.list({ status: 'Đang xử lý' })).length).toBe(4);
    expect((await service.list({ status: 'Chờ khách' })).length).toBe(3);
    expect((await service.list({ status: 'Đã đóng' })).length).toBe(3);
    expect((await service.list({ status: 'Chờ duyệt' })).length).toBe(2);
  });

  it('lọc theo loại và kênh: Giao trễ 4 dòng, Chat 6 dòng', async () => {
    const service = await buildService();
    expect((await service.list({ type: 'Giao trễ' })).length).toBe(4);
    expect((await service.list({ channel: 'Chat' })).length).toBe(6);
  });

  it('nhóm "chưa gọi lại" có đúng 6 dòng mẫu', async () => {
    const service = await buildService();
    const pending = await service.list({ needsCall: true });
    expect(pending).toHaveLength(6);
    expect(pending.map((ticket) => ticket.id).sort()).toEqual([
      'YC-019',
      'YC-022',
      'YC-024',
      'YC-025',
      'YC-030',
      'YC-031',
    ]);
  });

  it('tìm kiếm theo mã đơn, mã khách và mã ticket', async () => {
    const service = await buildService();
    expect((await service.list({ q: 'DH-1044' })).map((t) => t.id)).toEqual([
      'YC-031',
    ]);
    expect((await service.list({ q: 'kh-058' })).map((t) => t.id)).toEqual([
      'YC-030',
    ]);
    expect((await service.list({ q: 'yc-018' })).map((t) => t.id)).toEqual([
      'YC-018',
    ]);
  });

  it('tạo ticket mới: trạng thái Mới, người xử lý Chưa gán, mã tiếp theo YC-1001', async () => {
    const service = await buildService();
    const ticket = await service.create(createInput(), CSKH);
    expect(ticket.id).toBe('YC-1001');
    expect(ticket.status).toBe('Mới');
    expect(ticket.handler).toBe('Chưa gán');
    expect(ticket.createdBy).toBe('demo.customer-service');
    expect(ticket.closedAt).toBeNull();
    expect((await service.list()).length).toBe(17);
  });

  it('tạo ticket loại Giao trễ thì mặc định vào nhóm chưa gọi lại', async () => {
    const service = await buildService();
    const late = await service.create(
      createInput({ type: 'Giao trễ' }),
      CSKH,
    );
    expect(late.needsCall).toBe(true);
    const asking = await service.create(createInput(), CSKH);
    expect(asking.needsCall).toBe(false);
    const noted = await service.create(
      createInput({ needsCall: true }),
      CSKH,
    );
    expect(noted.needsCall).toBe(true);
  });

  it('tạo ticket sai vai (Điều phối viên) thì báo 409', async () => {
    const service = await buildService();
    await expect(
      service.create(createInput(), DISPATCHER),
    ).rejects.toThrow('Tạo ticket cần vai');
  });

  it('tạo ticket thiếu nội dung hoặc sai loại thì báo 400', async () => {
    const service = await buildService();
    await expect(
      service.create(createInput({ content: '   ' }), CSKH),
    ).rejects.toThrow('Tạo ticket cần có nội dung.');
    await expect(
      service.create(
        createInput({ type: 'Loại lạ' as CreateTicketInput['type'] }),
        CSKH,
      ),
    ).rejects.toThrow('Loại ticket phải là 1 trong');
  });

  it('đổi trạng thái xuôi từng bước: Mới -> Đang xử lý -> Chờ khách -> Đã đóng', async () => {
    const service = await buildService();
    const created = await service.create(createInput(), CSKH);
    const step1 = await service.changeStatus(
      created.id,
      { status: 'Đang xử lý' },
      CSKH,
    );
    expect(step1.status).toBe('Đang xử lý');
    expect(step1.closedAt).toBeNull();
    const step2 = await service.changeStatus(
      created.id,
      { status: 'Chờ khách' },
      MANAGER,
    );
    expect(step2.status).toBe('Chờ khách');
    const step3 = await service.changeStatus(
      created.id,
      { status: 'Đã đóng' },
      CSKH,
    );
    expect(step3.status).toBe('Đã đóng');
    expect(step3.closedAt).not.toBeNull();
  });

  it('đổi trạng thái nhảy cóc (Mới -> Đã đóng) thì báo 409', async () => {
    const service = await buildService();
    const created = await service.create(createInput(), CSKH);
    await expect(
      service.changeStatus(created.id, { status: 'Đã đóng' }, CSKH),
    ).rejects.toThrow('chỉ đổi sang "Đang xử lý"');
  });

  it('đổi trạng thái sai vai (Điều phối viên) thì báo 409', async () => {
    const service = await buildService();
    const created = await service.create(createInput(), CSKH);
    await expect(
      service.changeStatus(created.id, { status: 'Đang xử lý' }, DISPATCHER),
    ).rejects.toThrow('Đổi trạng thái ticket cần vai');
  });

  it('ticket đã đóng thì không đổi trạng thái nữa', async () => {
    const service = await buildService();
    const created = await service.create(createInput(), CSKH);
    await service.changeStatus(created.id, { status: 'Đang xử lý' }, CSKH);
    await service.changeStatus(created.id, { status: 'Chờ khách' }, CSKH);
    await service.changeStatus(created.id, { status: 'Đã đóng' }, CSKH);
    await expect(
      service.changeStatus(created.id, { status: 'Chờ khách' }, CSKH),
    ).rejects.toThrow('đã ở trạng thái "Đã đóng"');
  });

  it('đổi trạng thái ticket không có thì báo 404', async () => {
    const service = await buildService();
    await expect(
      service.changeStatus('YC-9999', { status: 'Đang xử lý' }, CSKH),
    ).rejects.toThrow('Không tìm thấy ticket YC-9999.');
  });

  it('KPI khớp với bảng mẫu: Mới 4, Đang xử lý 4, Chờ khách 3, Đã đóng hôm nay 0', async () => {
    const service = await buildService();
    // 3 dòng mẫu "Đã đóng" đóng ngày 02/11/2026, không phải hôm nay.
    expect(await service.kpis()).toEqual({
      newRequests: 4,
      inProgress: 4,
      waitingCustomer: 3,
      closedToday: 0,
    });
  });

  it('đóng 1 ticket hôm nay thì KPI Đã đóng hôm nay tăng lên 1', async () => {
    const service = await buildService();
    const created = await service.create(createInput(), CSKH);
    await service.changeStatus(created.id, { status: 'Đang xử lý' }, CSKH);
    await service.changeStatus(created.id, { status: 'Chờ khách' }, CSKH);
    await service.changeStatus(created.id, { status: 'Đã đóng' }, CSKH);
    const kpis = await service.kpis();
    expect(kpis.closedToday).toBe(1);
    expect(kpis.newRequests).toBe(4);
  });

  it('computeTicketKpis đếm Đã đóng hôm nay theo giờ Việt Nam', () => {
    const closedAt = new Date('2026-11-24T10:00:00+07:00').toISOString();
    const ticket = {
      id: 'YC-0001',
      customer: 'KH-001',
      orderId: 'DH-1001',
      type: 'Giao trễ',
      channel: 'Chat',
      content: 'Hỏi mốc giao.',
      status: 'Đã đóng',
      handler: 'Mai',
      needsCall: false,
      createdBy: 'seed',
      createdAt: closedAt,
      updatedAt: closedAt,
      closedAt,
    } as Ticket;
    const sameDay = new Date('2026-11-24T23:30:00+07:00');
    expect(computeTicketKpis([ticket], sameDay).closedToday).toBe(1);
    // 00:30 giờ Việt Nam ngày hôm sau: đã sang ngày mới.
    const nextDay = new Date('2026-11-25T00:30:00+07:00');
    expect(computeTicketKpis([ticket], nextDay).closedToday).toBe(0);
  });

  it('khởi động lại khi kho đã có dữ liệu thì không nạp seed lại', async () => {
    const service = await buildService();
    await service.create(createInput(), CSKH);
    await service.onModuleInit();
    expect((await service.list()).length).toBe(17);
    const second = await service.create(createInput(), CSKH);
    expect(second.id).toBe('YC-1002');
  });

  it('tạo ticket Hủy đơn thì vào thẳng Chờ duyệt, không cần gọi lại', async () => {
    const service = await buildService();
    const ticket = await service.create(
      createInput({ type: 'Hủy đơn', orderId: 'DH-1001' }),
      CSKH,
    );
    expect(ticket.status).toBe('Chờ duyệt');
    expect(ticket.needsCall).toBe(false);
    expect(ticket.decidedBy).toBeNull();
    expect(ticket.decisionReason).toBeNull();
  });

  it('tạo ticket Hoàn hàng thì vào thẳng Chờ duyệt', async () => {
    const service = await buildService();
    const ticket = await service.create(
      createInput({ type: 'Hoàn hàng', orderId: 'LS-1016' }),
      CSKH,
    );
    expect(ticket.status).toBe('Chờ duyệt');
    expect(ticket.needsCall).toBe(false);
  });

  it('duyệt ticket chờ duyệt: sang Đã duyệt, người xử lý là người duyệt', async () => {
    const service = await buildService();
    const approved = await service.approve(
      'YC-032',
      { reason: 'Khách xác nhận hủy, đơn chưa đóng gói.' },
      MANAGER,
    );
    expect(approved.status).toBe('Đã duyệt');
    expect(approved.decidedBy).toBe('demo.manager');
    expect(approved.decidedAt).not.toBeNull();
    expect(approved.decisionReason).toBe(
      'Khách xác nhận hủy, đơn chưa đóng gói.',
    );
    expect(approved.handler).toBe('demo.manager');
  });

  it('người tạo ticket không tự duyệt ticket của mình', async () => {
    const service = await buildService();
    const created = await service.create(
      createInput({ type: 'Hủy đơn', orderId: 'DH-1001' }),
      MANAGER,
    );
    await expect(
      service.approve(created.id, {}, MANAGER),
    ).rejects.toThrow('không được tự duyệt ticket của mình');
  });

  it('duyệt ticket sai vai (CSKH) thì báo 409', async () => {
    const service = await buildService();
    await expect(
      service.approve('YC-032', {}, CSKH),
    ).rejects.toThrow('Duyệt ticket cần vai');
  });

  it('duyệt ticket không ở trạng thái Chờ duyệt thì báo 409', async () => {
    const service = await buildService();
    await expect(
      service.approve('YC-018', {}, MANAGER),
    ).rejects.toThrow('chỉ duyệt được khi đang chờ duyệt');
  });

  it('từ chối ticket không có lý do thì báo 400', async () => {
    const service = await buildService();
    await expect(
      service.reject('YC-032', {}, MANAGER),
    ).rejects.toThrow('Từ chối ticket cần có lý do.');
    await expect(
      service.reject('YC-032', { reason: '   ' }, MANAGER),
    ).rejects.toThrow('Từ chối ticket cần có lý do.');
  });

  it('từ chối ticket có lý do: sang Từ chối, ghi người và lý do quyết', async () => {
    const service = await buildService();
    const rejected = await service.reject(
      'YC-032',
      { reason: 'Đơn đã đóng gói, hủy thì mất hàng.' },
      ADMIN,
    );
    expect(rejected.status).toBe('Từ chối');
    expect(rejected.decidedBy).toBe('demo.admin');
    expect(rejected.decisionReason).toBe('Đơn đã đóng gói, hủy thì mất hàng.');
    expect(rejected.handler).toBe('demo.admin');
    // Từ chối là trạng thái cuối: không duyệt hay áp lại được.
    await expect(
      service.approve('YC-032', {}, MANAGER),
    ).rejects.toThrow('chỉ duyệt được khi đang chờ duyệt');
  });

  it('đổi trạng thái thường trên ticket hàng chờ duyệt thì báo 409', async () => {
    const service = await buildService();
    await expect(
      service.changeStatus('YC-032', { status: 'Đang xử lý' }, CSKH),
    ).rejects.toThrow('đang ở hàng chờ duyệt');
  });

  it('áp ticket hủy đã duyệt: hủy shipment đang chạy, áp đơn sang Hủy, đóng ticket', async () => {
    const { service, orders, shipments } =
      await buildServiceWithStubs('Mới tạo');
    await service.approve('YC-032', {}, MANAGER);
    const applied = await service.apply('YC-032', ADMIN);
    expect(applied.status).toBe('Đã đóng');
    expect(applied.handler).toBe('demo.admin');
    expect(applied.closedAt).not.toBeNull();
    expect(shipments.cancelForOrder).toHaveBeenCalledWith(
      'DH-1001',
      expect.stringContaining('hủy'),
      ADMIN,
    );
    expect(orders.applyTicketDecision).toHaveBeenCalledWith(
      'DH-1001',
      'Hủy',
      ADMIN,
      expect.objectContaining({
        ticketId: 'YC-032',
        reason: 'Khách gọi hủy đơn, lý do đổi ý không mua nữa',
      }),
    );
    expect(
      (orders.applyTicketDecision as jest.Mock).mock.calls[0][3],
    ).not.toHaveProperty('handling');
  });

  it('áp ticket hoàn đã duyệt: chỉ áp khi đơn đã giao, kèm hướng xử lý', async () => {
    const { service, orders } = await buildServiceWithStubs('Đã giao');
    await service.approve('YC-033', {}, MANAGER);
    const applied = await service.apply('YC-033', ADMIN);
    expect(applied.status).toBe('Đã đóng');
    expect(orders.applyTicketDecision).toHaveBeenCalledWith(
      'LS-1016',
      'Hoàn',
      ADMIN,
      expect.objectContaining({
        ticketId: 'YC-033',
        handling:
          'Khách trả 3 chai nước mắm cá cơm NM-CA, lý do đổi sang loại khác',
      }),
    );
  });

  it('áp ticket hoàn khi đơn chưa giao thì lỗi và ticket vẫn mở', async () => {
    const { service, orders } =
      await buildServiceWithStubs('Mới tạo');
    await service.approve('YC-033', {}, MANAGER);
    await expect(service.apply('YC-033', ADMIN)).rejects.toThrow(
      'chỉ áp được cho đơn đang ở trạng thái "Đã giao"',
    );
    expect(orders.applyTicketDecision).not.toHaveBeenCalled();
    expect((await service.get('YC-033')).status).toBe('Đã duyệt');
  });

  it('áp ticket khi đơn đã đóng thì lỗi và ticket vẫn mở', async () => {
    const { service, orders } = await buildServiceWithStubs('Hủy');
    await service.approve('YC-032', {}, MANAGER);
    await expect(service.apply('YC-032', ADMIN)).rejects.toThrow(
      'đã ở trạng thái đóng "Hủy"',
    );
    expect(orders.applyTicketDecision).not.toHaveBeenCalled();
    expect((await service.get('YC-032')).status).toBe('Đã duyệt');
  });

  it('áp ticket khi đơn không có thật thì lỗi và ticket vẫn mở', async () => {
    const { service, orders } = await buildServiceWithStubs('Mới tạo');
    orders.findOne.mockRejectedValueOnce(
      new NotFoundException('Không tìm thấy đơn DH-9999.'),
    );
    const created = await service.create(
      createInput({ type: 'Hủy đơn', orderId: 'DH-9999' }),
      CSKH,
    );
    await service.approve(created.id, {}, MANAGER);
    await expect(service.apply(created.id, ADMIN)).rejects.toThrow(
      'không có thật; ticket vẫn mở',
    );
    expect((await service.get(created.id)).status).toBe('Đã duyệt');
  });

  it('áp ticket chưa duyệt thì báo 409', async () => {
    const { service } = await buildServiceWithStubs('Mới tạo');
    await expect(service.apply('YC-032', ADMIN)).rejects.toThrow(
      'chỉ áp được khi đã duyệt',
    );
  });

  it('tệp seed sai thì chặn khởi động', async () => {
    const service = await buildServiceWithEmptyStore();
    process.env.TICKETS_SEED_PATH = '/tmp/khong-co-tep-seed-ticket.json';
    try {
      await expect(service.onModuleInit()).rejects.toThrow(
        'Không đọc được tệp seed ticket',
      );
    } finally {
      delete process.env.TICKETS_SEED_PATH;
    }
  });
});
