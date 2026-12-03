// SPDX-License-Identifier: Apache-2.0
import { AddressService } from '../address/address.service';
import { ApprovalService } from '../approvals/approval.service';
import { InMemoryApprovalStore } from '../approvals/approval.store';
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import { ChannelsService } from '../channels/channel.service';
import { InMemoryChannelStore } from '../channels/channel.store';
import { CskhAgentStatusService } from '../cskh-agent-status/cskh-agent-status.service';
import { InMemoryCskhAgentStatusStore } from '../cskh-agent-status/cskh-agent-status.store';
import { InventoryService } from '../inventory/inventory.service';
import { OrdersService } from '../orders/orders.service';
import type { Order } from '../orders/orders.types';
import { WorkflowInstanceService } from '../workflow/instance.service';
import { InMemoryWorkflowInstanceStore } from '../workflow/instance.store';
import { WorkflowService } from '../workflow/workflow.service';
import {
  AssignmentsService,
  CallLogsService,
} from '../assignments/assignment.service';
import {
  InMemoryAssignmentStore,
  InMemoryCallLogStore,
} from '../assignments/assignment.store';
import { TelesaleService } from './telesale.service';

const DISPATCHER: Caller = {
  userId: 'user-son',
  username: 'son',
  roles: ['Điều phối viên'],
};
const CSKH_LAN: Caller = {
  userId: 'user-lan',
  username: 'lan',
  roles: ['Nhân viên chăm sóc khách hàng'],
};
const CSKH_HOA: Caller = {
  userId: 'user-hoa',
  username: 'hoa',
  roles: ['Nhân viên chăm sóc khách hàng'],
};

const ORDER_ADDRESS = {
  province: 'Hà Nội',
  ward: 'Phường Hai Bà Trưng',
  street: 'Số 8 phố Hàng Bè',
};

async function buildServices(): Promise<{
  orders: OrdersService;
  audit: AuditService;
  assignments: AssignmentsService;
  callLogs: CallLogsService;
  telesale: TelesaleService;
  agentStatus: CskhAgentStatusService;
}> {
  const workflow = new WorkflowService();
  workflow.onModuleInit();
  const audit = new AuditService();
  const inventory = new InventoryService();
  await inventory.onModuleInit();
  const address = new AddressService();
  address.onModuleInit();
  const instances = new WorkflowInstanceService(
    workflow,
    audit,
    new InMemoryWorkflowInstanceStore(),
  );
  const approvals = new ApprovalService(audit, new InMemoryApprovalStore());
  const channels = new ChannelsService(audit, new InMemoryChannelStore());
  await channels.onModuleInit();
  const orders = new OrdersService(
    workflow,
    audit,
    inventory,
    address,
    instances,
    approvals,
    undefined,
    undefined,
    channels,
  );
  const assignmentStore = new InMemoryAssignmentStore();
  // Vòng tròn xây dựng tay: trạng thái cần TelesaleService để tự gán,
  // TelesaleService cần trạng thái để đọc (chặn khi 'Tạm dừng') và cần
  // AssignmentsService đã khởi tạo. Xây trạng thái trước (chưa gắn
  // telesale), rồi gắn telesale vào sau khi TelesaleService xong.
  const agentStatus = new CskhAgentStatusService(
    audit,
    new InMemoryCskhAgentStatusStore(),
  );
  const assignments = new AssignmentsService(
    orders,
    audit,
    assignmentStore,
    agentStatus,
  );
  await assignments.onModuleInit();
  const callLogs = new CallLogsService(
    orders,
    audit,
    approvals,
    assignmentStore,
    new InMemoryCallLogStore(),
    agentStatus,
  );
  await callLogs.onModuleInit();
  const telesale = new TelesaleService(
    orders,
    assignments,
    audit,
    agentStatus,
    callLogs,
  );
  (
    agentStatus as unknown as { telesale: TelesaleService | null }
  ).telesale = telesale;
  return {
    orders,
    audit,
    assignments,
    callLogs,
    telesale,
    agentStatus,
  };
}

async function createOrder(
  orders: OrdersService,
  key: string,
  deadline: string | null,
): Promise<Order> {
  return orders.create(
    {
      idempotencyKey: key,
      customer: 'Hộ nước mắm A',
      channelId: 'K-1001',
      items: [{ sku: 'NM-40', quantity: 1 }],
      address: ORDER_ADDRESS,
      ...(deadline === null ? {} : { deadline }),
    },
    DISPATCHER,
  );
}

// Mốc giao tính theo giờ thật lúc chạy test, để test xác định dù chạy lúc nào.
function isoFromNow(ms: number): string {
  return new Date(Date.now() + ms).toISOString();
}

// Đơn lỗi phân tách, mốc giao còn xa (7 ngày): tạo bằng chuỗi thô rồi ghi
// lỗi qua đường sửa đơn (chỉ ghi lỗi, giữ nguyên địa chỉ và tin cậy null).
async function createSplitErrorOrder(
  services: Awaited<ReturnType<typeof buildServices>>,
  key: string,
): Promise<Order> {
  const order = await services.orders.create(
    {
      idempotencyKey: key,
      customer: 'Hộ nước mắm A',
      channelId: 'K-1001',
      items: [{ sku: 'NM-40', quantity: 1 }],
      address: { raw: 'Phường Không Có, Hà Nội' },
      deadline: isoFromNow(7 * 24 * 60 * 60 * 1000),
    },
    DISPATCHER,
  );
  expect(order.addressTrust).toBeNull();
  await services.orders.update(
    order.id,
    {
      address: {
        splitError: {
          code: 'ward-not-in-province',
          message: "Phường 'Phường Không Có' không có trong tỉnh 'Hà Nội'.",
        },
      },
    },
    DISPATCHER,
  );
  return services.orders.findOne(order.id);
}

describe('Telesale auto-assign (mục 10)', () => {
  it('chuyển Tạm dừng sang Sẵn sàng thì tự gán cuộc ưu tiên cao nhất, ghi audit ai-next-call.created', async () => {
    const services = await buildServices();
    const overdue = await createOrder(
      services.orders,
      'key-auto-overdue',
      isoFromNow(-60 * 60 * 1000),
    );
    await createOrder(
      services.orders,
      'key-auto-soon',
      isoFromNow(2 * 60 * 60 * 1000),
    );
    await services.agentStatus.setOwnStatus(CSKH_LAN, 'Tạm dừng');
    expect(
      await services.assignments.list({ kind: 'telesale' }),
    ).toHaveLength(0);
    await services.agentStatus.setOwnStatus(CSKH_LAN, 'Sẵn sàng');
    const assigned = await services.assignments.list({
      kind: 'telesale',
      assignedTo: 'lan',
      status: 'Chờ xử lý',
    });
    expect(assigned).toHaveLength(1);
    expect(assigned[0]).toMatchObject({
      orderId: overdue.id,
      kind: 'telesale',
      status: 'Chờ xử lý',
    });
    const created = (await services.audit.getAll()).filter(
      (record) => record.action === 'ai-next-call.created',
    );
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ actor: 'lan', orderId: overdue.id });
  });

  it('nhân viên mặc định Sẵn sàng (chưa có dòng trạng thái) thì setOwnStatus Sẵn sàng vẫn tự gán đơn lỗi phân tách', async () => {
    const services = await buildServices();
    const order = await createSplitErrorOrder(services, 'key-auto-split-error');
    expect(await services.agentStatus.getStatus('lan')).toBe('Sẵn sàng');
    await services.agentStatus.setOwnStatus(CSKH_LAN, 'Sẵn sàng');
    const assigned = await services.assignments.list({
      kind: 'telesale',
      assignedTo: 'lan',
    });
    expect(assigned).toHaveLength(1);
    expect(assigned[0].orderId).toBe(order.id);
  });

  it('chuyển sang Tạm dừng thì không tự gán', async () => {
    const services = await buildServices();
    await createOrder(
      services.orders,
      'key-auto-paused',
      isoFromNow(-60 * 60 * 1000),
    );
    await services.agentStatus.setOwnStatus(CSKH_LAN, 'Tạm dừng');
    expect(
      await services.assignments.list({ kind: 'telesale' }),
    ).toHaveLength(0);
    expect(await services.telesale.autoAssign(CSKH_LAN)).toBeNull();
  });

  it('đang cầm cuộc Đang xử lý mà chuyển về Sẵn sàng thì không gán thêm', async () => {
    const services = await buildServices();
    const first = await createOrder(
      services.orders,
      'key-auto-busy-first',
      isoFromNow(-2 * 60 * 60 * 1000),
    );
    await createOrder(
      services.orders,
      'key-auto-busy-second',
      isoFromNow(-60 * 60 * 1000),
    );
    const next = await services.telesale.next(CSKH_LAN);
    expect(next.assignment?.orderId).toBe(first.id);
    await services.assignments.start(next.assignment?.id as string, CSKH_LAN);
    expect(await services.agentStatus.getStatus('lan')).toBe('Đang gọi');
    // Nhân viên tự chuyển về Sẵn sàng khi đang cầm cuộc đang xử lý:
    // trạng thái đổi được, nhưng không được gán thêm cuộc mới.
    await services.agentStatus.setOwnStatus(CSKH_LAN, 'Sẵn sàng');
    expect(await services.agentStatus.getStatus('lan')).toBe('Sẵn sàng');
    expect(
      await services.assignments.list({ kind: 'telesale' }),
    ).toHaveLength(1);
  });

  it('đơn đã có phân đơn đang hoạt động thì không tự gán cho người khác', async () => {
    const services = await buildServices();
    const taken = await createOrder(
      services.orders,
      'key-auto-taken',
      isoFromNow(-2 * 60 * 60 * 1000),
    );
    const free = await createOrder(
      services.orders,
      'key-auto-free',
      isoFromNow(-60 * 60 * 1000),
    );
    // Điều phối viên chia tay đơn quá hạn nhất cho Hoa trước.
    await services.assignments.create(
      { orderId: taken.id, kind: 'telesale', assignedTo: 'hoa' },
      DISPATCHER,
    );
    await services.agentStatus.setOwnStatus(CSKH_LAN, 'Sẵn sàng');
    const lanAssigned = await services.assignments.list({
      kind: 'telesale',
      assignedTo: 'lan',
    });
    expect(lanAssigned).toHaveLength(1);
    expect(lanAssigned[0].orderId).toBe(free.id);
    const hoaAssigned = await services.assignments.list({
      kind: 'telesale',
      assignedTo: 'hoa',
    });
    expect(hoaAssigned).toHaveLength(1);
    expect(hoaAssigned[0].orderId).toBe(taken.id);
  });

  it('ghi xong cuộc vẫn Sẵn sàng thì server tự gán cuộc tiếp theo, không cần client bấm tiếp', async () => {
    const services = await buildServices();
    const first = await createOrder(
      services.orders,
      'key-auto-log-first',
      isoFromNow(-2 * 60 * 60 * 1000),
    );
    const second = await createOrder(
      services.orders,
      'key-auto-log-second',
      isoFromNow(-60 * 60 * 1000),
    );
    const next = await services.telesale.next(CSKH_LAN);
    expect(next.assignment?.orderId).toBe(first.id);
    const assignmentId = next.assignment?.id as string;
    await services.assignments.start(assignmentId, CSKH_LAN);
    // Hẹn giao lại xa (+2 ngày) để đơn vừa gọi xong không còn là ứng viên
    // ưu tiên (mốc giao xa, tin cậy đủ, không ở Chờ chia).
    await services.callLogs.create(
      {
        assignmentId,
        result: 'Thành công',
        durationSeconds: 120,
        orderAction: 'reschedule-delivery',
        orderActionDetail: isoFromNow(2 * 24 * 60 * 60 * 1000),
      },
      CSKH_LAN,
    );
    expect(await services.agentStatus.getStatus('lan')).toBe('Sẵn sàng');
    expect(
      (await services.assignments.get(assignmentId)).status,
    ).toBe('Hoàn thành');
    // Chỉ ghi log, không gọi next tay: server đã tự gán cuộc tiếp theo.
    const pending = await services.assignments.list({
      kind: 'telesale',
      assignedTo: 'lan',
      status: 'Chờ xử lý',
    });
    expect(pending).toHaveLength(1);
    expect(pending[0].orderId).toBe(second.id);
  });

  it('tạm dừng giữa cuộc rồi ghi xong thì vẫn Tạm dừng, không tự gán', async () => {
    const services = await buildServices();
    await createOrder(
      services.orders,
      'key-auto-pause-mid-first',
      isoFromNow(-2 * 60 * 60 * 1000),
    );
    await createOrder(
      services.orders,
      'key-auto-pause-mid-second',
      isoFromNow(-60 * 60 * 1000),
    );
    const next = await services.telesale.next(CSKH_LAN);
    const assignmentId = next.assignment?.id as string;
    await services.assignments.start(assignmentId, CSKH_LAN);
    await services.agentStatus.setOwnStatus(CSKH_LAN, 'Tạm dừng');
    await services.callLogs.create(
      {
        assignmentId,
        result: 'Thành công',
        durationSeconds: 120,
        orderAction: 'reschedule-delivery',
        orderActionDetail: isoFromNow(2 * 24 * 60 * 60 * 1000),
      },
      CSKH_LAN,
    );
    expect(await services.agentStatus.getStatus('lan')).toBe('Tạm dừng');
    expect(
      await services.assignments.list({ kind: 'telesale' }),
    ).toHaveLength(1);
  });

  it('hết đơn ưu tiên thì chuyển Sẵn sàng không tạo gì, không báo lỗi', async () => {
    const services = await buildServices();
    await createOrder(
      services.orders,
      'key-auto-none',
      isoFromNow(7 * 24 * 60 * 60 * 1000),
    );
    await services.agentStatus.setOwnStatus(CSKH_LAN, 'Sẵn sàng');
    expect(
      await services.assignments.list({ kind: 'telesale' }),
    ).toHaveLength(0);
    const result = await services.telesale.autoAssign(CSKH_LAN);
    expect(result?.assignment).toBeNull();
    expect(result?.reason).toBe('Đã hết đơn cần ưu tiên gọi.');
  });

  it('autoAssign trực tiếp: đang cầm phân đơn Chờ xử lý thì trả luôn phân đơn đó, không tạo mới', async () => {
    const services = await buildServices();
    await createOrder(
      services.orders,
      'key-auto-existing',
      isoFromNow(-60 * 60 * 1000),
    );
    const first = await services.telesale.next(CSKH_LAN);
    expect(first.existing).toBe(false);
    const second = await services.telesale.autoAssign(CSKH_LAN);
    expect(second?.existing).toBe(true);
    expect(second?.assignment?.id).toBe(first.assignment?.id);
    expect(
      await services.assignments.list({ kind: 'telesale' }),
    ).toHaveLength(1);
  });

  it('autoAssign trực tiếp: đang Đang gọi thì trả null, không gán thêm', async () => {
    const services = await buildServices();
    await createOrder(
      services.orders,
      'key-auto-calling',
      isoFromNow(-60 * 60 * 1000),
    );
    await services.agentStatus.setOwnStatus(CSKH_LAN, 'Đang gọi');
    expect(await services.telesale.autoAssign(CSKH_LAN)).toBeNull();
    expect(
      await services.assignments.list({ kind: 'telesale' }),
    ).toHaveLength(0);
  });

  it('đơn vừa ghi Thành công thì chuyển Sẵn sàng cũng không tự gán lại đơn đó', async () => {
    const services = await buildServices();
    const order = await createOrder(
      services.orders,
      'key-auto-done',
      isoFromNow(-60 * 60 * 1000),
    );
    const next = await services.telesale.next(CSKH_LAN);
    expect(next.assignment?.orderId).toBe(order.id);
    const assignmentId = next.assignment?.id as string;
    await services.assignments.start(assignmentId, CSKH_LAN);
    await services.callLogs.create(
      { assignmentId, result: 'Thành công', durationSeconds: 90 },
      CSKH_LAN,
    );
    expect(
      (await services.assignments.get(assignmentId)).status,
    ).toBe('Hoàn thành');
    // Ghi xong đã tự về Sẵn sàng và tự gán (không có đơn nào khác nên
    // không tạo gì); chuyển Sẵn sàng lại cũng không gán lại đơn vừa gọi.
    await services.agentStatus.setOwnStatus(CSKH_LAN, 'Sẵn sàng');
    expect(
      await services.assignments.list({ kind: 'telesale' }),
    ).toHaveLength(1);
    const result = await services.telesale.autoAssign(CSKH_LAN);
    expect(result?.assignment).toBeNull();
    expect(result?.reason).toBe('Đã hết đơn cần ưu tiên gọi.');
  });
});
