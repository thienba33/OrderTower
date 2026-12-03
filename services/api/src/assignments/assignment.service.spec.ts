// SPDX-License-Identifier: Apache-2.0
import { AddressService } from '../address/address.service';
import { TelesaleService } from '../ai-assignments/telesale.service';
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
import type { OrderShipmentEvidence } from '../orders/order-shipment-gate';
import type { Order } from '../orders/orders.types';
import { WorkflowInstanceService } from '../workflow/instance.service';
import { InMemoryWorkflowInstanceStore } from '../workflow/instance.store';
import { WorkflowService } from '../workflow/workflow.service';
import { AssignmentsService, CallLogsService } from './assignment.service';
import {
  InMemoryAssignmentStore,
  InMemoryCallLogStore,
} from './assignment.store';

async function buildServices(): Promise<{
  orders: OrdersService;
  audit: AuditService;
  assignments: AssignmentsService;
  callLogs: CallLogsService;
  approvals: ApprovalService;
  agentStatus: CskhAgentStatusService;
  evidence: OrderShipmentEvidence[];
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
  // Cổng bằng chứng shipment giả: test đẩy bằng chứng vào mảng evidence
  // để đưa đơn tới Đang giao/Đã giao, giống orders.service.spec.ts. Mặc
  // định rỗng nên các test không chuyển giao không bị ảnh hưởng.
  const evidence: OrderShipmentEvidence[] = [];
  const shipmentGate = {
    findByOrderId: async () => [...evidence],
  };
  const orders = new OrdersService(
    workflow,
    audit,
    inventory,
    address,
    instances,
    approvals,
    undefined,
    shipmentGate,
    channels,
  );
  // CallLogsService dùng chung kho phân đơn với AssignmentsService, để
  // trạng thái phân đơn đổi khi ghi nhật ký được cả 2 service cùng thấy.
  // Cả 2 cùng dùng chung trạng thái nhân viên để test chuyển trạng thái
  // tự động khi bắt đầu/ghi log.
  const assignmentStore = new InMemoryAssignmentStore();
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
  return { orders, audit, assignments, callLogs, approvals, agentStatus, evidence };
}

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
// CSKH kiêm Điều phối viên: người có cả 2 vai hủy trực tiếp được qua
// cuộc gọi; CSKH chỉ có 1 vai thì ghi nhận yêu cầu hủy để duyệt thay vì
// hủy trực tiếp, vì chuyển Hủy trong định nghĩa luồng yêu cầu vai Điều
// phối viên trong khi ghi nhật ký yêu cầu vai CSKH.
const CSKH_LAN_DISPATCHER: Caller = {
  userId: 'user-lan',
  username: 'lan',
  roles: ['Nhân viên chăm sóc khách hàng', 'Điều phối viên'],
};
const WAREHOUSE_MINH: Caller = {
  userId: 'user-minh',
  username: 'minh',
  roles: ['Nhân viên kho'],
};
const DRIVER: Caller = {
  userId: 'user-tx',
  username: 'tx',
  roles: ['Tài xế'],
};
const MANAGER: Caller = {
  userId: 'user-quanly',
  username: 'quan-ly',
  roles: ['Quản lý'],
};

const ORDER_ADDRESS = {
  province: 'Hà Nội',
  ward: 'Phường Hai Bà Trưng',
  street: 'Số 8 phố Hàng Bè',
};

async function createOrder(
  orders: OrdersService,
  key = 'key-1',
): Promise<Order> {
  return orders.create(
    {
      idempotencyKey: key,
      customer: 'Hộ nước mắm A',
      channelId: 'K-1001',
      items: [{ sku: 'NM-40', quantity: 1 }],
      address: ORDER_ADDRESS,
    },
    DISPATCHER,
  );
}

async function actionCount(
  audit: AuditService,
  action: string,
): Promise<number> {
  const records = await audit.getAll();
  return records.filter((record) => record.action === action).length;
}

async function assignmentDeniedCount(audit: AuditService): Promise<number> {
  return actionCount(audit, 'assignment.transition.denied');
}

async function callLogDeniedCount(audit: AuditService): Promise<number> {
  return actionCount(audit, 'call-log.transition.denied');
}

describe('AssignmentsService', () => {
  it('tạo phân đơn gọi điện ở trạng thái Chờ xử lý, ghi audit assignment.created', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'telesale', assignedTo: 'lan' },
      DISPATCHER,
    );
    expect(assignment.id).toBe('PC-1001');
    expect(assignment.orderId).toBe(order.id);
    expect(assignment.kind).toBe('telesale');
    expect(assignment.assignedTo).toBe('lan');
    expect(assignment.assignedBy).toBe('son');
    expect(assignment.status).toBe('Chờ xử lý');
    expect(assignment.cancelReason).toBeNull();
    expect(await actionCount(services.audit, 'assignment.created')).toBe(1);
    const created = (await services.audit.getAll()).find(
      (record) => record.action === 'assignment.created',
    );
    expect(created).toMatchObject({
      actor: 'son',
      orderId: order.id,
      from: null,
      to: 'Chờ xử lý',
    });
  });

  it('tạo phân đơn kho cho cùng đơn được, 2 loại không chặn nhau', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    const telesale = await services.assignments.create(
      { orderId: order.id, kind: 'telesale', assignedTo: 'lan' },
      DISPATCHER,
    );
    const warehouse = await services.assignments.create(
      { orderId: order.id, kind: 'warehouse', assignedTo: 'minh' },
      DISPATCHER,
    );
    expect(telesale.id).toBe('PC-1001');
    expect(warehouse.id).toBe('PC-1002');
    expect(warehouse.kind).toBe('warehouse');
  });

  it('tạo phân đơn bởi CSKH thì báo 409, không ghi audit', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    await expect(
      services.assignments.create(
        { orderId: order.id, kind: 'telesale', assignedTo: 'lan' },
        CSKH_LAN,
      ),
    ).rejects.toThrow('Tạo phân đơn cần vai Điều phối viên');
    expect(await actionCount(services.audit, 'assignment.created')).toBe(0);
  });

  it('tạo phân đơn cho đơn không có thì 404, không ghi audit', async () => {
    const services = await buildServices();
    await expect(
      services.assignments.create(
        { orderId: 'DH-9999', kind: 'telesale', assignedTo: 'lan' },
        DISPATCHER,
      ),
    ).rejects.toThrow('Không tìm thấy đơn DH-9999');
    expect(await actionCount(services.audit, 'assignment.created')).toBe(0);
  });

  it('tạo phân đơn sai loại thì báo 400', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    await expect(
      services.assignments.create(
        // @ts-expect-error kiểm tra loại sai lọt qua typecheck
        { orderId: order.id, kind: 'giao-nhanh', assignedTo: 'lan' },
        DISPATCHER,
      ),
    ).rejects.toThrow('Loại phân đơn chỉ là "telesale" hoặc "warehouse"');
    expect(await services.assignments.list()).toHaveLength(0);
  });

  it('tạo phân đơn thiếu tên người được giao thì báo 400', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    await expect(
      services.assignments.create(
        { orderId: order.id, kind: 'telesale', assignedTo: '   ' },
        DISPATCHER,
      ),
    ).rejects.toThrow('Tạo phân đơn cần có tên tài khoản được giao');
    expect(await services.assignments.list()).toHaveLength(0);
  });

  it('đơn đã có phân đơn cùng loại đang xử lý thì tạo thêm báo 409, không ghi audit', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    await services.assignments.create(
      { orderId: order.id, kind: 'telesale', assignedTo: 'lan' },
      DISPATCHER,
    );
    await expect(
      services.assignments.create(
        { orderId: order.id, kind: 'telesale', assignedTo: 'hoa' },
        DISPATCHER,
      ),
    ).rejects.toThrow('đã có phân đơn gọi điện đang xử lý (PC-1001');
    expect(await actionCount(services.audit, 'assignment.created')).toBe(1);
  });

  it('đơn có phân đơn đã hủy thì tạo phân đơn cùng loại mới được', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    const first = await services.assignments.create(
      { orderId: order.id, kind: 'telesale', assignedTo: 'lan' },
      DISPATCHER,
    );
    await services.assignments.cancel(
      first.id,
      { reason: 'Khách đã tự gọi tới, không cần gọi nữa' },
      DISPATCHER,
    );
    const second = await services.assignments.create(
      { orderId: order.id, kind: 'telesale', assignedTo: 'hoa' },
      DISPATCHER,
    );
    expect(second.id).toBe('PC-1002');
    expect(second.status).toBe('Chờ xử lý');
  });

  it('bắt đầu xử lý bởi người được giao, ghi audit assignment.started', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'telesale', assignedTo: 'lan' },
      DISPATCHER,
    );
    const started = await services.assignments.start(
      assignment.id,
      CSKH_LAN,
    );
    expect(started.status).toBe('Đang xử lý');
    expect(await actionCount(services.audit, 'assignment.started')).toBe(1);
    const record = (await services.audit.getAll()).find(
      (item) => item.action === 'assignment.started',
    );
    expect(record).toMatchObject({
      actor: 'lan',
      orderId: order.id,
      from: 'Chờ xử lý',
      to: 'Đang xử lý',
    });
  });

  it('điều phối viên cũng bắt đầu được phân đơn không phải của mình', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'warehouse', assignedTo: 'minh' },
      DISPATCHER,
    );
    const started = await services.assignments.start(
      assignment.id,
      DISPATCHER,
    );
    expect(started.status).toBe('Đang xử lý');
  });

  it('bắt đầu bởi người khác thì báo 409 quyền, ghi audit denied', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'telesale', assignedTo: 'lan' },
      DISPATCHER,
    );
    await expect(
      services.assignments.start(assignment.id, CSKH_HOA),
    ).rejects.toThrow('Bắt đầu phân đơn PC-1001 chỉ dành cho lan');
    expect(await assignmentDeniedCount(services.audit)).toBe(1);
  });

  it('bắt đầu phân đơn đã xử lý thì báo 409 trạng thái, kiểm trạng thái trước quyền', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'telesale', assignedTo: 'lan' },
      DISPATCHER,
    );
    await services.assignments.start(assignment.id, CSKH_LAN);
    // Người khác bắt đầu phân đơn đang xử lý: lỗi trạng thái, không phải lỗi quyền.
    await expect(
      services.assignments.start(assignment.id, CSKH_HOA),
    ).rejects.toThrow('chỉ bắt đầu xử lý khi phân đơn ở "Chờ xử lý"');
    expect(await assignmentDeniedCount(services.audit)).toBe(1);
  });

  it('bắt đầu phân đơn không có thì 404', async () => {
    const services = await buildServices();
    await expect(
      services.assignments.start('PC-9999', DISPATCHER),
    ).rejects.toThrow('Không tìm thấy phân đơn PC-9999');
  });

  it('hoàn thành phân đơn kho bởi người được giao, ghi audit assignment.completed', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'warehouse', assignedTo: 'minh' },
      DISPATCHER,
    );
    await services.assignments.start(assignment.id, WAREHOUSE_MINH);
    const done = await services.assignments.complete(
      assignment.id,
      WAREHOUSE_MINH,
    );
    expect(done.status).toBe('Hoàn thành');
    expect(await actionCount(services.audit, 'assignment.completed')).toBe(1);
    const record = (await services.audit.getAll()).find(
      (item) => item.action === 'assignment.completed',
    );
    expect(record).toMatchObject({
      actor: 'minh',
      orderId: order.id,
      from: 'Đang xử lý',
      to: 'Hoàn thành',
    });
  });

  it('nhân viên kho bắt đầu/hoàn thành phiếu kho đồng bộ trạng thái đơn', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders, 'key-sync-warehouse');
    await services.orders.transition(
      order.id,
      { to: 'Đã kiểm tra' },
      DISPATCHER,
    );
    await services.orders.transition(
      order.id,
      { to: 'Chờ kho' },
      DISPATCHER,
    );
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'warehouse', assignedTo: 'minh' },
      DISPATCHER,
    );

    await services.assignments.start(assignment.id, WAREHOUSE_MINH);
    expect((await services.orders.findOne(order.id)).state).toBe(
      'Đang đóng gói',
    );
    await services.assignments.complete(assignment.id, WAREHOUSE_MINH);
    expect((await services.orders.findOne(order.id)).state).toBe(
      'Chờ điều xe',
    );
  });

  it('hoàn thành phân đơn gọi điện trực tiếp thì báo 400', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'telesale', assignedTo: 'lan' },
      DISPATCHER,
    );
    await services.assignments.start(assignment.id, CSKH_LAN);
    await expect(
      services.assignments.complete(assignment.id, CSKH_LAN),
    ).rejects.toThrow('hoàn thành bằng cách ghi nhật ký cuộc gọi');
    expect(await actionCount(services.audit, 'assignment.completed')).toBe(0);
  });

  it('hoàn thành phân đơn kho chưa bắt đầu thì báo 409 trạng thái, ghi audit denied', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'warehouse', assignedTo: 'minh' },
      DISPATCHER,
    );
    await expect(
      services.assignments.complete(assignment.id, WAREHOUSE_MINH),
    ).rejects.toThrow('chỉ hoàn thành khi phân đơn ở "Đang xử lý"');
    expect(await assignmentDeniedCount(services.audit)).toBe(1);
  });

  it('hoàn thành phân đơn kho bởi người khác thì báo 409 quyền, ghi audit denied', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'warehouse', assignedTo: 'minh' },
      DISPATCHER,
    );
    await services.assignments.start(assignment.id, WAREHOUSE_MINH);
    await expect(
      services.assignments.complete(assignment.id, CSKH_LAN),
    ).rejects.toThrow('Hoàn thành phân đơn PC-1001 chỉ dành cho minh');
    expect(await assignmentDeniedCount(services.audit)).toBe(1);
  });

  it('hủy phân đơn bởi điều phối viên, lưu lý do, ghi audit assignment.cancelled', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'telesale', assignedTo: 'lan' },
      DISPATCHER,
    );
    const cancelled = await services.assignments.cancel(
      assignment.id,
      { reason: 'Đơn đã hủy theo yêu cầu khách' },
      DISPATCHER,
    );
    expect(cancelled.status).toBe('Đã hủy');
    expect(cancelled.cancelReason).toBe('Đơn đã hủy theo yêu cầu khách');
    expect(await actionCount(services.audit, 'assignment.cancelled')).toBe(1);
    const record = (await services.audit.getAll()).find(
      (item) => item.action === 'assignment.cancelled',
    );
    expect(record).toMatchObject({
      actor: 'son',
      orderId: order.id,
      from: 'Chờ xử lý',
      to: 'Đã hủy',
    });
  });

  it('hủy phân đơn thiếu lý do thì báo 400', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'telesale', assignedTo: 'lan' },
      DISPATCHER,
    );
    await expect(
      services.assignments.cancel(assignment.id, { reason: '  ' }, DISPATCHER),
    ).rejects.toThrow('Hủy phân đơn cần có lý do');
    expect(
      (await services.assignments.get(assignment.id)).status,
    ).toBe('Chờ xử lý');
  });

  it('hủy phân đơn bởi CSKH thì báo 409 quyền, ghi audit denied', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'telesale', assignedTo: 'lan' },
      DISPATCHER,
    );
    await expect(
      services.assignments.cancel(
        assignment.id,
        { reason: 'Không cần nữa' },
        CSKH_LAN,
      ),
    ).rejects.toThrow('Hủy phân đơn cần vai Điều phối viên');
    expect(await assignmentDeniedCount(services.audit)).toBe(1);
  });

  it('hủy phân đơn đã hoàn thành thì báo 409 trạng thái, ghi audit denied', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'warehouse', assignedTo: 'minh' },
      DISPATCHER,
    );
    await services.assignments.start(assignment.id, WAREHOUSE_MINH);
    await services.assignments.complete(assignment.id, WAREHOUSE_MINH);
    await expect(
      services.assignments.cancel(
        assignment.id,
        { reason: 'Hủy muộn' },
        DISPATCHER,
      ),
    ).rejects.toThrow('chỉ hủy khi phân đơn còn đang xử lý');
    expect(await assignmentDeniedCount(services.audit)).toBe(1);
  });

  it('get không tìm thấy thì 404, list lọc theo orderId, assignedTo, kind và status', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    const telesale = await services.assignments.create(
      { orderId: order.id, kind: 'telesale', assignedTo: 'lan' },
      DISPATCHER,
    );
    await services.assignments.create(
      { orderId: order.id, kind: 'warehouse', assignedTo: 'minh' },
      DISPATCHER,
    );
    await expect(services.assignments.get('PC-9999')).rejects.toThrow(
      'Không tìm thấy phân đơn PC-9999',
    );
    expect(await services.assignments.list()).toHaveLength(2);
    expect(
      await services.assignments.list({ orderId: order.id }),
    ).toHaveLength(2);
    expect(
      await services.assignments.list({ orderId: 'DH-9999' }),
    ).toHaveLength(0);
    expect(
      await services.assignments.list({ assignedTo: 'lan' }),
    ).toHaveLength(1);
    expect(
      await services.assignments.list({ kind: 'warehouse' }),
    ).toHaveLength(1);
    expect(
      await services.assignments.list({ status: 'Chờ xử lý' }),
    ).toHaveLength(2);
    await services.assignments.start(telesale.id, CSKH_LAN);
    expect(
      await services.assignments.list({ status: 'Chờ xử lý' }),
    ).toHaveLength(1);
    expect(
      await services.assignments.list({ status: 'Đang xử lý' }),
    ).toHaveLength(1);
  });
});

describe('CallLogsService', () => {
  async function startedTelesaleAssignment(
    services: Awaited<ReturnType<typeof buildServices>>,
  ): Promise<{ order: Order; assignmentId: string }> {
    const order = await createOrder(services.orders);
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'telesale', assignedTo: 'lan' },
      DISPATCHER,
    );
    await services.assignments.start(assignment.id, CSKH_LAN);
    return { order, assignmentId: assignment.id };
  }

  it('ghi nhật ký thành công, phân đơn tự sang Hoàn thành, ghi 2 audit', async () => {
    const services = await buildServices();
    const { order, assignmentId } = await startedTelesaleAssignment(services);
    const { log, orderAdjustment } = await services.callLogs.create(
      {
        assignmentId,
        result: 'Thành công',
        durationSeconds: 180,
        note: 'Khách xác nhận địa chỉ',
      },
      CSKH_LAN,
    );
    expect(log.id).toBe('CG-1001');
    expect(log.assignmentId).toBe(assignmentId);
    expect(log.orderId).toBe(order.id);
    expect(log.caller).toBe('lan');
    expect(log.result).toBe('Thành công');
    expect(log.durationSeconds).toBe(180);
    expect(log.note).toBe('Khách xác nhận địa chỉ');
    // Không gửi orderAction thì giữ hành vi cũ: không điều chỉnh đơn.
    expect(log.orderAction).toBe('none');
    expect(log.orderActionDetail).toBeNull();
    expect(orderAdjustment).toBeNull();
    expect(
      (await services.assignments.get(assignmentId)).status,
    ).toBe('Hoàn thành');
    expect(await actionCount(services.audit, 'call-log.created')).toBe(1);
    expect(await actionCount(services.audit, 'assignment.completed')).toBe(1);
    const record = (await services.audit.getAll()).find(
      (item) => item.action === 'call-log.created',
    );
    expect(record).toMatchObject({
      actor: 'lan',
      orderId: order.id,
      from: 'Đang xử lý',
      to: 'Hoàn thành',
    });
  });

  it('ghi nhật ký thất bại và thời lượng 0 giây vẫn được', async () => {
    const services = await buildServices();
    const { assignmentId } = await startedTelesaleAssignment(services);
    const { log } = await services.callLogs.create(
      { assignmentId, result: 'Thất bại', durationSeconds: 0 },
      CSKH_LAN,
    );
    expect(log.result).toBe('Thất bại');
    expect(log.durationSeconds).toBe(0);
    expect(log.note).toBeNull();
  });

  it('ghi nhật ký bởi Điều phối viên thì báo 409, không ghi audit', async () => {
    const services = await buildServices();
    const { assignmentId } = await startedTelesaleAssignment(services);
    await expect(
      services.callLogs.create(
        { assignmentId, result: 'Thành công', durationSeconds: 60 },
        DISPATCHER,
      ),
    ).rejects.toThrow('Ghi nhật ký cuộc gọi cần vai Nhân viên chăm sóc khách hàng');
    expect(await actionCount(services.audit, 'call-log.created')).toBe(0);
  });

  it('ghi nhật ký cho phân đơn không có thì 404, không ghi audit', async () => {
    const services = await buildServices();
    await expect(
      services.callLogs.create(
        { assignmentId: 'PC-9999', result: 'Thành công', durationSeconds: 60 },
        CSKH_LAN,
      ),
    ).rejects.toThrow('Không tìm thấy phân đơn PC-9999');
    expect(await actionCount(services.audit, 'call-log.created')).toBe(0);
  });

  it('ghi nhật ký cho phân đơn kho thì báo 400', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'warehouse', assignedTo: 'minh' },
      DISPATCHER,
    );
    await expect(
      services.callLogs.create(
        {
          assignmentId: assignment.id,
          result: 'Thành công',
          durationSeconds: 60,
        },
        CSKH_LAN,
      ),
    ).rejects.toThrow('Chỉ phân đơn gọi điện mới ghi nhật ký cuộc gọi');
    expect(await actionCount(services.audit, 'call-log.created')).toBe(0);
  });

  it('ghi nhật ký khi phân đơn chưa bắt đầu thì báo 409 trạng thái, ghi audit denied', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'telesale', assignedTo: 'lan' },
      DISPATCHER,
    );
    await expect(
      services.callLogs.create(
        {
          assignmentId: assignment.id,
          result: 'Thành công',
          durationSeconds: 60,
        },
        CSKH_LAN,
      ),
    ).rejects.toThrow(
      'chỉ ghi nhật ký cuộc gọi khi phân đơn ở "Đang xử lý"',
    );
    expect(await callLogDeniedCount(services.audit)).toBe(1);
  });

  it('ghi nhật ký bởi CSKH khác thì báo 409 quyền, ghi audit denied', async () => {
    const services = await buildServices();
    const { assignmentId } = await startedTelesaleAssignment(services);
    await expect(
      services.callLogs.create(
        { assignmentId, result: 'Thành công', durationSeconds: 60 },
        CSKH_HOA,
      ),
    ).rejects.toThrow(
      'Ghi nhật ký cuộc gọi cho phân đơn PC-1001 chỉ dành cho lan',
    );
    expect(await callLogDeniedCount(services.audit)).toBe(1);
  });

  it('kết quả sai thì báo 400, thời lượng âm thì báo 400', async () => {
    const services = await buildServices();
    const { assignmentId } = await startedTelesaleAssignment(services);
    await expect(
      services.callLogs.create(
        {
          assignmentId,
          // @ts-expect-error kiểm tra kết quả sai lọt qua typecheck
          result: 'Chưa gọi được',
          durationSeconds: 60,
        },
        CSKH_LAN,
      ),
    ).rejects.toThrow(
      'Kết quả cuộc gọi chỉ là "Thành công", "Thất bại", "Không nghe máy" hoặc "Hẹn gọi lại"',
    );
    await expect(
      services.callLogs.create(
        { assignmentId, result: 'Thành công', durationSeconds: -5 },
        CSKH_LAN,
      ),
    ).rejects.toThrow('Thời lượng cuộc gọi phải là số giây không âm');
    expect(await services.callLogs.list()).toHaveLength(0);
    expect(
      (await services.assignments.get(assignmentId)).status,
    ).toBe('Đang xử lý');
  });

  it('kết quả mới "Không nghe máy" và "Hẹn gọi lại" ghi được, phân đơn vẫn sang Hoàn thành', async () => {
    const services = await buildServices();
    const first = await startedTelesaleAssignment(services);
    const noAnswer = await services.callLogs.create(
      { assignmentId: first.assignmentId, result: 'Không nghe máy', durationSeconds: 30 },
      CSKH_LAN,
    );
    expect(noAnswer.log.result).toBe('Không nghe máy');
    expect(
      (await services.assignments.get(first.assignmentId)).status,
    ).toBe('Hoàn thành');
    const order2 = await createOrder(services.orders, 'key-2');
    const assignment2 = await services.assignments.create(
      { orderId: order2.id, kind: 'telesale', assignedTo: 'lan' },
      DISPATCHER,
    );
    await services.assignments.start(assignment2.id, CSKH_LAN);
    const callback = await services.callLogs.create(
      { assignmentId: assignment2.id, result: 'Hẹn gọi lại', durationSeconds: 45 },
      CSKH_LAN,
    );
    expect(callback.log.result).toBe('Hẹn gọi lại');
    expect(
      (await services.assignments.get(assignment2.id)).status,
    ).toBe('Hoàn thành');
  });

  it('ghi kết quả Thành công thì xóa cờ Chờ chia của đơn, ghi audit unrouted', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    await services.orders.routeToCskh(order.id, DISPATCHER, {
      reason: 'khách vào danh sách hạn chế (cờ HG-1001), cần telesale liên hệ giải quyết',
    });
    expect(
      (await services.orders.findOne(order.id)).routedToCskhAt,
    ).not.toBeNull();
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'telesale', assignedTo: 'lan' },
      DISPATCHER,
    );
    await services.assignments.start(assignment.id, CSKH_LAN);
    await services.callLogs.create(
      { assignmentId: assignment.id, result: 'Thành công', durationSeconds: 120 },
      CSKH_LAN,
    );
    expect(
      (await services.orders.findOne(order.id)).routedToCskhAt,
    ).toBeNull();
    expect(
      await actionCount(services.audit, 'order.unrouted-from-cskh'),
    ).toBe(1);
  });

  it('bắt đầu gọi thì trạng thái sang Đang gọi, ghi nhật ký xong thì về Sẵn sàng', async () => {
    const services = await buildServices();
    expect(await services.agentStatus.getStatus('lan')).toBe('Sẵn sàng');
    const { assignmentId } = await startedTelesaleAssignment(services);
    expect(await services.agentStatus.getStatus('lan')).toBe('Đang gọi');
    await services.callLogs.create(
      { assignmentId, result: 'Thành công', durationSeconds: 60 },
      CSKH_LAN,
    );
    expect(await services.agentStatus.getStatus('lan')).toBe('Sẵn sàng');
  });

  it('ghi nhật ký xong khi đang Tạm dừng thì giữ Tạm dừng', async () => {
    const services = await buildServices();
    const { assignmentId } = await startedTelesaleAssignment(services);
    await services.agentStatus.setOwnStatus(CSKH_LAN, 'Tạm dừng');
    await services.callLogs.create(
      { assignmentId, result: 'Thành công', durationSeconds: 60 },
      CSKH_LAN,
    );
    expect(await services.agentStatus.getStatus('lan')).toBe('Tạm dừng');
  });

  it('ghi kết quả Hẹn gọi lại thì giữ cờ Chờ chia để đơn ở lại hàng chờ', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    await services.orders.routeToCskh(order.id, DISPATCHER, {
      reason: 'khách vào danh sách hạn chế (cờ HG-1001), cần telesale liên hệ giải quyết',
    });
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'telesale', assignedTo: 'lan' },
      DISPATCHER,
    );
    await services.assignments.start(assignment.id, CSKH_LAN);
    await services.callLogs.create(
      { assignmentId: assignment.id, result: 'Hẹn gọi lại', durationSeconds: 60 },
      CSKH_LAN,
    );
    expect(
      (await services.orders.findOne(order.id)).routedToCskhAt,
    ).not.toBeNull();
    expect(
      await actionCount(services.audit, 'order.unrouted-from-cskh'),
    ).toBe(0);
  });

  it('ghi nhật ký lần 2 cho phân đơn đã hoàn thành thì báo 409 trạng thái', async () => {
    const services = await buildServices();
    const { assignmentId } = await startedTelesaleAssignment(services);
    await services.callLogs.create(
      { assignmentId, result: 'Thành công', durationSeconds: 120 },
      CSKH_LAN,
    );
    await expect(
      services.callLogs.create(
        { assignmentId, result: 'Thất bại', durationSeconds: 30 },
        CSKH_LAN,
      ),
    ).rejects.toThrow(
      'chỉ ghi nhật ký cuộc gọi khi phân đơn ở "Đang xử lý"',
    );
    expect(await callLogDeniedCount(services.audit)).toBe(1);
    expect(await services.callLogs.list()).toHaveLength(1);
  });

  it('quản lý đọc được danh sách, list lọc theo orderId, caller và assignmentId', async () => {
    const services = await buildServices();
    const { order, assignmentId } = await startedTelesaleAssignment(services);
    await services.callLogs.create(
      { assignmentId, result: 'Thành công', durationSeconds: 90 },
      CSKH_LAN,
    );
    const order2 = await createOrder(services.orders, 'key-2');
    const assignment2 = await services.assignments.create(
      { orderId: order2.id, kind: 'telesale', assignedTo: 'hoa' },
      DISPATCHER,
    );
    await services.assignments.start(assignment2.id, CSKH_HOA);
    await services.callLogs.create(
      { assignmentId: assignment2.id, result: 'Thất bại', durationSeconds: 45 },
      CSKH_HOA,
    );
    expect(await services.callLogs.list()).toHaveLength(2);
    expect(
      await services.callLogs.list({ orderId: order.id }),
    ).toHaveLength(1);
    expect(await services.callLogs.list({ caller: 'lan' })).toHaveLength(1);
    expect(await services.callLogs.list({ caller: 'hoa' })).toHaveLength(1);
    expect(
      await services.callLogs.list({ assignmentId }),
    ).toHaveLength(1);
    expect(
      await services.callLogs.list({ assignmentId: 'PC-9999' }),
    ).toHaveLength(0);
    // Quản lý không ghi được nhật ký nhưng đọc được danh sách: vai đọc
    // không giới hạn, chỉ ghi mới kiểm vai.
    expect(
      (await services.callLogs.list({ caller: 'lan' }))[0].caller,
    ).toBe('lan');
    expect(MANAGER.roles).toContain('Quản lý');
  });

  // Mốc giao tính theo giờ thật lúc chạy test, để test xác định dù chạy lúc nào.
  function isoFromNow(ms: number): string {
    return new Date(Date.now() + ms).toISOString();
  }

  async function startedAssignmentForOrder(
    services: Awaited<ReturnType<typeof buildServices>>,
    order: Order,
  ): Promise<string> {
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'telesale', assignedTo: 'lan' },
      DISPATCHER,
    );
    await services.assignments.start(assignment.id, CSKH_LAN);
    return assignment.id;
  }

  // Đưa đơn tới 1 trạng thái trước/khi giao bằng chuyển thật + bằng chứng
  // shipment giả, giống driveToDelivered ở orders.service.spec.ts.
  async function driveToState(
    services: Awaited<ReturnType<typeof buildServices>>,
    order: Order,
    target:
      | 'Chờ kho'
      | 'Đang đóng gói'
      | 'Chờ điều xe'
      | 'Đang giao'
      | 'Đã giao',
  ): Promise<void> {
    const { orders, evidence } = services;
    for (const step of [
      { to: 'Đã kiểm tra', caller: DISPATCHER },
      { to: 'Chờ kho', caller: DISPATCHER },
      { to: 'Đang đóng gói', caller: WAREHOUSE_MINH },
      { to: 'Chờ điều xe', caller: WAREHOUSE_MINH },
    ]) {
      await orders.transition(order.id, { to: step.to }, step.caller);
      if (step.to === target) return;
    }
    evidence.push({ status: 'Đang giao', proofPhotoKey: null });
    await orders.transition(order.id, { to: 'Đang giao' }, DISPATCHER);
    if (target === 'Đang giao') return;
    evidence.push({
      status: 'Đã giao',
      proofPhotoKey: 'chung-tu/DH-1001/anh-giao.jpg',
    });
    await orders.transition(order.id, { to: 'Đã giao' }, DRIVER);
  }

  it('update-address thành công: đơn Mới tạo đổi sang chuỗi thô mới, tin cậy về null', async () => {
    const services = await buildServices();
    const { order, assignmentId } = await startedTelesaleAssignment(services);
    const newRaw = 'Số 12 phố Hàng Bè, Phường Hai Bà Trưng, Hà Nội';
    const { log, orderAdjustment } = await services.callLogs.create(
      {
        assignmentId,
        result: 'Thành công',
        durationSeconds: 120,
        orderAction: 'update-address',
        orderActionDetail: newRaw,
      },
      CSKH_LAN,
    );
    expect(log.orderAction).toBe('update-address');
    expect(log.orderActionDetail).toBe(newRaw);
    expect(orderAdjustment).toEqual({
      action: 'update-address',
      detail: newRaw,
    });
    const updated = await services.orders.findOne(order.id);
    expect(updated.address?.raw).toBe(newRaw);
    expect(updated.addressTrust).toBeNull();
    expect(updated.address?.splitError).toBeUndefined();
    expect(updated.state).toBe('Mới tạo');
    expect(
      (await services.assignments.get(assignmentId)).status,
    ).toBe('Hoàn thành');
    expect(
      await actionCount(services.audit, 'call-log.order-address-updated'),
    ).toBe(1);
    const record = (await services.audit.getAll()).find(
      (item) => item.action === 'call-log.order-address-updated',
    );
    // Audit chỉ giữ địa chỉ đã ẩn số nhà, không lưu nguyên chuỗi thô.
    expect(record).toMatchObject({ orderId: order.id });
    expect(record?.to).toContain('[đã ẩn số nhà]');
    expect(record?.to).not.toContain('Số 12');
    expect(record?.from).toContain('[đã ẩn số nhà]');
    expect(record?.from).not.toContain('Số 8');
  });

  it('update-address thiếu địa chỉ mới thì báo 400, không lưu log', async () => {
    const services = await buildServices();
    const { assignmentId } = await startedTelesaleAssignment(services);
    await expect(
      services.callLogs.create(
        {
          assignmentId,
          result: 'Thành công',
          durationSeconds: 60,
          orderAction: 'update-address',
        },
        CSKH_LAN,
      ),
    ).rejects.toThrow('Đổi địa chỉ qua cuộc gọi cần có địa chỉ thô mới');
    expect(await services.callLogs.list()).toHaveLength(0);
    expect(
      (await services.assignments.get(assignmentId)).status,
    ).toBe('Đang xử lý');
  });

  it('update-address khi đơn đã đóng thì báo 409, không lưu log', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    await services.orders.transition(
      order.id,
      { to: 'Hủy', reason: 'Khách hủy trước khi gọi' },
      DISPATCHER,
    );
    const assignmentId = await startedAssignmentForOrder(services, order);
    await expect(
      services.callLogs.create(
        {
          assignmentId,
          result: 'Thành công',
          durationSeconds: 60,
          orderAction: 'update-address',
          orderActionDetail: 'Số 12 phố Hàng Bè, Phường Hai Bà Trưng, Hà Nội',
        },
        CSKH_LAN,
      ),
    ).rejects.toThrow('đang ở trạng thái "Hủy"');
    expect(await services.callLogs.list()).toHaveLength(0);
    expect(
      (await services.assignments.get(assignmentId)).status,
    ).toBe('Đang xử lý');
  });

  it('update-address khi đơn Đang giao thì báo 409 hướng sang Điều phối viên sửa tay, không lưu log', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    await driveToState(services, order, 'Đang giao');
    const assignmentId = await startedAssignmentForOrder(services, order);
    await expect(
      services.callLogs.create(
        {
          assignmentId,
          result: 'Thành công',
          durationSeconds: 60,
          orderAction: 'update-address',
          orderActionDetail: 'Số 12 phố Hàng Bè, Phường Hai Bà Trưng, Hà Nội',
        },
        CSKH_LAN,
      ),
    ).rejects.toThrow(
      /chỉ đổi được địa chỉ qua cuộc gọi khi đơn ở "Mới tạo", "Đã kiểm tra" hoặc "Chờ kho"\. Nhờ Điều phối viên sửa địa chỉ tay cho đơn này\./,
    );
    expect(await services.callLogs.list()).toHaveLength(0);
    expect(
      (await services.assignments.get(assignmentId)).status,
    ).toBe('Đang xử lý');
    expect((await services.orders.findOne(order.id)).state).toBe('Đang giao');
  });

  it('update-address khi đơn Chờ kho thì được', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    await driveToState(services, order, 'Chờ kho');
    const assignmentId = await startedAssignmentForOrder(services, order);
    const newRaw = 'Số 12 phố Hàng Bè, Phường Hai Bà Trưng, Hà Nội';
    const { log, orderAdjustment } = await services.callLogs.create(
      {
        assignmentId,
        result: 'Thành công',
        durationSeconds: 90,
        orderAction: 'update-address',
        orderActionDetail: newRaw,
      },
      CSKH_LAN,
    );
    expect(log.orderAction).toBe('update-address');
    expect(orderAdjustment).toEqual({
      action: 'update-address',
      detail: newRaw,
    });
    const updated = await services.orders.findOne(order.id);
    expect(updated.address?.raw).toBe(newRaw);
    expect(updated.addressTrust).toBeNull();
    expect(updated.state).toBe('Chờ kho');
    expect(
      (await services.assignments.get(assignmentId)).status,
    ).toBe('Hoàn thành');
  });

  it('update-address khi đơn Đang đóng gói thì báo 409, không lưu log', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    await driveToState(services, order, 'Đang đóng gói');
    const assignmentId = await startedAssignmentForOrder(services, order);
    await expect(
      services.callLogs.create(
        {
          assignmentId,
          result: 'Thành công',
          durationSeconds: 60,
          orderAction: 'update-address',
          orderActionDetail: 'Số 12 phố Hàng Bè, Phường Hai Bà Trưng, Hà Nội',
        },
        CSKH_LAN,
      ),
    ).rejects.toThrow(
      /chỉ đổi được địa chỉ qua cuộc gọi khi đơn ở "Mới tạo", "Đã kiểm tra" hoặc "Chờ kho"\. Nhờ Điều phối viên sửa địa chỉ tay cho đơn này\./,
    );
    expect(await services.callLogs.list()).toHaveLength(0);
    expect(
      (await services.assignments.get(assignmentId)).status,
    ).toBe('Đang xử lý');
    expect((await services.orders.findOne(order.id)).state).toBe(
      'Đang đóng gói',
    );
  });

  it('update-address khi đơn Chờ điều xe thì báo 409, không lưu log', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    await driveToState(services, order, 'Chờ điều xe');
    const assignmentId = await startedAssignmentForOrder(services, order);
    await expect(
      services.callLogs.create(
        {
          assignmentId,
          result: 'Thành công',
          durationSeconds: 60,
          orderAction: 'update-address',
          orderActionDetail: 'Số 12 phố Hàng Bè, Phường Hai Bà Trưng, Hà Nội',
        },
        CSKH_LAN,
      ),
    ).rejects.toThrow(
      /chỉ đổi được địa chỉ qua cuộc gọi khi đơn ở "Mới tạo", "Đã kiểm tra" hoặc "Chờ kho"\. Nhờ Điều phối viên sửa địa chỉ tay cho đơn này\./,
    );
    expect(await services.callLogs.list()).toHaveLength(0);
    expect(
      (await services.assignments.get(assignmentId)).status,
    ).toBe('Đang xử lý');
    expect((await services.orders.findOne(order.id)).state).toBe(
      'Chờ điều xe',
    );
  });

  it('update-address khi đơn Đã giao thì báo 409, không lưu log', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    await driveToState(services, order, 'Đã giao');
    const assignmentId = await startedAssignmentForOrder(services, order);
    await expect(
      services.callLogs.create(
        {
          assignmentId,
          result: 'Thành công',
          durationSeconds: 60,
          orderAction: 'update-address',
          orderActionDetail: 'Số 12 phố Hàng Bè, Phường Hai Bà Trưng, Hà Nội',
        },
        CSKH_LAN,
      ),
    ).rejects.toThrow('đang ở trạng thái "Đã giao"');
    expect(await services.callLogs.list()).toHaveLength(0);
    expect(
      (await services.assignments.get(assignmentId)).status,
    ).toBe('Đang xử lý');
  });

  it('cancel-order thành công với người có cả 2 vai: đơn sang Hủy kèm lý do', async () => {
    const services = await buildServices();
    const { order, assignmentId } = await startedTelesaleAssignment(services);
    const reason = 'Khách đổi ý, không lấy nữa';
    const { log, orderAdjustment, cancelApproval } =
      await services.callLogs.create(
        {
          assignmentId,
          result: 'Thành công',
          durationSeconds: 90,
          orderAction: 'cancel-order',
          orderActionDetail: reason,
        },
        CSKH_LAN_DISPATCHER,
      );
    expect(log.orderAction).toBe('cancel-order');
    expect(log.orderActionDetail).toBe(reason);
    expect(orderAdjustment).toEqual({ action: 'cancel-order', detail: reason });
    expect(cancelApproval).toBeNull();
    expect(log.cancelApprovalId).toBeNull();
    expect((await services.orders.findOne(order.id)).state).toBe('Hủy');
    expect(
      await actionCount(services.audit, 'call-log.order-cancelled'),
    ).toBe(1);
    const record = (await services.audit.getAll()).find(
      (item) => item.action === 'call-log.order-cancelled',
    );
    expect(record).toMatchObject({
      orderId: order.id,
      from: 'Mới tạo',
      to: 'Hủy',
    });
  });

  it('cancel-order thiếu lý do thì báo 400, không lưu log', async () => {
    const services = await buildServices();
    const { assignmentId } = await startedTelesaleAssignment(services);
    await expect(
      services.callLogs.create(
        {
          assignmentId,
          result: 'Thành công',
          durationSeconds: 60,
          orderAction: 'cancel-order',
        },
        CSKH_LAN_DISPATCHER,
      ),
    ).rejects.toThrow('Hủy đơn qua cuộc gọi cần có lý do hủy');
    expect(await services.callLogs.list()).toHaveLength(0);
  });

  it('cancel-order khi đơn đã đi xa (Chờ kho) thì báo 409, không lưu log', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    await services.orders.transition(order.id, { to: 'Đã kiểm tra' }, DISPATCHER);
    await services.orders.transition(order.id, { to: 'Chờ kho' }, DISPATCHER);
    const assignmentId = await startedAssignmentForOrder(services, order);
    await expect(
      services.callLogs.create(
        {
          assignmentId,
          result: 'Thành công',
          durationSeconds: 60,
          orderAction: 'cancel-order',
          orderActionDetail: 'Khách hủy',
        },
        CSKH_LAN_DISPATCHER,
      ),
    ).rejects.toThrow('chỉ hủy được từ "Mới tạo" hoặc "Đã kiểm tra"');
    expect(await services.callLogs.list()).toHaveLength(0);
    expect(
      (await services.assignments.get(assignmentId)).status,
    ).toBe('Đang xử lý');
  });

  it('cancel-order với CSKH chỉ có 1 vai thì tạo yêu cầu hủy chờ duyệt, đơn chưa hủy', async () => {
    const services = await buildServices();
    const { order, assignmentId } = await startedTelesaleAssignment(services);
    const reason = 'Khách hủy';
    const { log, orderAdjustment, cancelApproval } =
      await services.callLogs.create(
        {
          assignmentId,
          result: 'Thành công',
          durationSeconds: 60,
          orderAction: 'cancel-order',
          orderActionDetail: reason,
        },
        CSKH_LAN,
      );
    expect(log.orderAction).toBe('cancel-order');
    expect(log.orderActionDetail).toBe(reason);
    expect(orderAdjustment).toEqual({ action: 'cancel-order', detail: reason });
    expect(cancelApproval).not.toBeNull();
    expect(cancelApproval?.type).toBe('order.cancel-request');
    expect(cancelApproval?.subjectId).toBe(order.id);
    expect(cancelApproval?.requestedBy).toBe('lan');
    expect(cancelApproval?.status).toBe('pending');
    expect(cancelApproval?.reason).toBe(`${reason} (Cuộc gọi ${log.id})`);
    expect(log.cancelApprovalId).toBe(cancelApproval?.id);
    expect((await services.orders.findOne(order.id)).state).toBe('Mới tạo');
    expect(await services.callLogs.list()).toHaveLength(1);
    // Nhật ký đã lưu mang mã phê duyệt nên lịch sử hiện đúng câu chờ
    // duyệt cả sau khi tải lại trang, không chỉ trong phiên ghi.
    expect((await services.callLogs.list())[0].cancelApprovalId).toBe(
      cancelApproval?.id,
    );
    expect(
      (await services.assignments.get(assignmentId)).status,
    ).toBe('Hoàn thành');
    expect(
      await actionCount(services.audit, 'call-log.cancel-requested'),
    ).toBe(1);
    expect(
      await actionCount(services.audit, 'approval.requested'),
    ).toBe(1);
  });

  it('yêu cầu hủy được duyệt rồi Điều phối viên thực thi thì đơn sang Hủy, phê duyệt dùng 1 lần', async () => {
    const services = await buildServices();
    const { order, assignmentId } = await startedTelesaleAssignment(services);
    const { cancelApproval } = await services.callLogs.create(
      {
        assignmentId,
        result: 'Thành công',
        durationSeconds: 60,
        orderAction: 'cancel-order',
        orderActionDetail: 'Khách hủy',
      },
      CSKH_LAN,
    );
    expect(cancelApproval).not.toBeNull();
    const approvalId = (cancelApproval as { id: string }).id;
    const decided = await services.approvals.approve(approvalId, MANAGER);
    expect(decided.status).toBe('approved');
    const cancelled = await services.orders.cancelWithApproval(
      order.id,
      approvalId,
      DISPATCHER,
    );
    expect(cancelled.state).toBe('Hủy');
    expect(
      (await services.approvals.get(approvalId)).appliedAt,
    ).not.toBeNull();
    await expect(
      services.orders.cancelWithApproval(order.id, approvalId, DISPATCHER),
    ).rejects.toThrow('đã được dùng');
  });

  it('yêu cầu hủy bị từ chối thì đơn giữ nguyên', async () => {
    const services = await buildServices();
    const { order, assignmentId } = await startedTelesaleAssignment(services);
    const { cancelApproval } = await services.callLogs.create(
      {
        assignmentId,
        result: 'Thành công',
        durationSeconds: 60,
        orderAction: 'cancel-order',
        orderActionDetail: 'Khách hủy',
      },
      CSKH_LAN,
    );
    const approvalId = (cancelApproval as { id: string }).id;
    const decided = await services.approvals.reject(
      approvalId,
      MANAGER,
      'Chưa đủ căn cứ hủy',
    );
    expect(decided.status).toBe('rejected');
    expect((await services.orders.findOne(order.id)).state).toBe('Mới tạo');
  });

  it('Điều phối viên duyệt yêu cầu hủy thì bị chặn theo luật phê duyệt hiện có', async () => {
    const services = await buildServices();
    const { assignmentId } = await startedTelesaleAssignment(services);
    const { cancelApproval } = await services.callLogs.create(
      {
        assignmentId,
        result: 'Thành công',
        durationSeconds: 60,
        orderAction: 'cancel-order',
        orderActionDetail: 'Khách hủy',
      },
      CSKH_LAN,
    );
    const approvalId = (cancelApproval as { id: string }).id;
    await expect(
      services.approvals.approve(approvalId, DISPATCHER),
    ).rejects.toThrow('Duyệt phê duyệt cần vai Quản lý hoặc Quản trị viên');
  });

  it('confirm-address chỉ ghi nhận, không đổi đơn', async () => {
    const services = await buildServices();
    const { order, assignmentId } = await startedTelesaleAssignment(services);
    const before = await services.orders.findOne(order.id);
    const { log, orderAdjustment } = await services.callLogs.create(
      {
        assignmentId,
        result: 'Thành công',
        durationSeconds: 60,
        orderAction: 'confirm-address',
      },
      CSKH_LAN,
    );
    expect(log.orderAction).toBe('confirm-address');
    expect(log.orderActionDetail).toBeNull();
    expect(orderAdjustment).toEqual({
      action: 'confirm-address',
      detail: null,
    });
    const after = await services.orders.findOne(order.id);
    expect(after.address).toEqual(before.address);
    expect(after.addressTrust).toBe(before.addressTrust);
    expect(after.state).toBe(before.state);
    expect(
      await actionCount(services.audit, 'call-log.address-confirmed'),
    ).toBe(1);
  });

  it('confirm-delivery chỉ ghi nhận, không đổi đơn', async () => {
    const services = await buildServices();
    const { order, assignmentId } = await startedTelesaleAssignment(services);
    const { orderAdjustment } = await services.callLogs.create(
      {
        assignmentId,
        result: 'Thành công',
        durationSeconds: 60,
        orderAction: 'confirm-delivery',
      },
      CSKH_LAN,
    );
    expect(orderAdjustment).toEqual({
      action: 'confirm-delivery',
      detail: null,
    });
    expect((await services.orders.findOne(order.id)).state).toBe(
      order.state,
    );
    expect(
      await actionCount(services.audit, 'call-log.delivery-confirmed'),
    ).toBe(1);
  });

  it('confirm-cod chỉ ghi nhận, không đổi đơn', async () => {
    const services = await buildServices();
    const { order, assignmentId } = await startedTelesaleAssignment(services);
    const { orderAdjustment } = await services.callLogs.create(
      {
        assignmentId,
        result: 'Thành công',
        durationSeconds: 60,
        orderAction: 'confirm-cod',
      },
      CSKH_LAN,
    );
    expect(orderAdjustment).toEqual({
      action: 'confirm-cod',
      detail: null,
    });
    expect((await services.orders.findOne(order.id)).state).toBe(
      order.state,
    );
    expect(
      await actionCount(services.audit, 'call-log.cod-confirmed'),
    ).toBe(1);
  });

  it('reschedule-delivery thành công: mốc giao hẹn đổi sang mốc mới', async () => {
    const services = await buildServices();
    const { order, assignmentId } = await startedTelesaleAssignment(services);
    const newDeadline = isoFromNow(2 * 24 * 60 * 60 * 1000);
    const { log, orderAdjustment } = await services.callLogs.create(
      {
        assignmentId,
        result: 'Thành công',
        durationSeconds: 60,
        orderAction: 'reschedule-delivery',
        orderActionDetail: newDeadline,
      },
      CSKH_LAN,
    );
    expect(log.orderAction).toBe('reschedule-delivery');
    expect(log.orderActionDetail).toBe(newDeadline);
    expect(orderAdjustment).toEqual({
      action: 'reschedule-delivery',
      detail: newDeadline,
    });
    expect((await services.orders.findOne(order.id)).deadline).toBe(
      newDeadline,
    );
    expect(
      await actionCount(services.audit, 'call-log.order-deadline-updated'),
    ).toBe(1);
    const record = (await services.audit.getAll()).find(
      (item) => item.action === 'call-log.order-deadline-updated',
    );
    expect(record).toMatchObject({
      orderId: order.id,
      from: 'không có',
      to: newDeadline,
    });
  });

  it('reschedule-delivery sai định dạng hoặc quá khứ thì báo 400, không lưu log', async () => {
    const services = await buildServices();
    const { assignmentId } = await startedTelesaleAssignment(services);
    await expect(
      services.callLogs.create(
        {
          assignmentId,
          result: 'Thành công',
          durationSeconds: 60,
          orderAction: 'reschedule-delivery',
          orderActionDetail: 'ngày mai lúc 10 giờ',
        },
        CSKH_LAN,
      ),
    ).rejects.toThrow('không đúng định dạng ngày giờ');
    await expect(
      services.callLogs.create(
        {
          assignmentId,
          result: 'Thành công',
          durationSeconds: 60,
          orderAction: 'reschedule-delivery',
          orderActionDetail: isoFromNow(-60 * 60 * 1000),
        },
        CSKH_LAN,
      ),
    ).rejects.toThrow('Mốc giao mới phải ở tương lai');
    expect(await services.callLogs.list()).toHaveLength(0);
  });

  it('reschedule-delivery khi đơn đã hủy thì báo 409, không lưu log', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    await services.orders.transition(
      order.id,
      { to: 'Hủy', reason: 'Khách hủy trước khi gọi' },
      DISPATCHER,
    );
    const assignmentId = await startedAssignmentForOrder(services, order);
    await expect(
      services.callLogs.create(
        {
          assignmentId,
          result: 'Thành công',
          durationSeconds: 60,
          orderAction: 'reschedule-delivery',
          orderActionDetail: isoFromNow(24 * 60 * 60 * 1000),
        },
        CSKH_LAN,
      ),
    ).rejects.toThrow('không hẹn lại giờ giao được');
    expect(await services.callLogs.list()).toHaveLength(0);
  });

  it('orderAction lạ thì báo 400, không lưu log', async () => {
    const services = await buildServices();
    const { assignmentId } = await startedTelesaleAssignment(services);
    await expect(
      services.callLogs.create(
        {
          assignmentId,
          result: 'Thành công',
          durationSeconds: 60,
          // @ts-expect-error kiểm tra action lạ lọt qua typecheck
          orderAction: 'doi-ten-khach',
        },
        CSKH_LAN,
      ),
    ).rejects.toThrow('Điều chỉnh đơn chỉ là');
    expect(await services.callLogs.list()).toHaveLength(0);
  });

  it('đơn đã chuyển CSKH hiện trong hàng chờ chia và biến mất khỏi đó sau khi đã có phân đơn đang hoạt động', async () => {
    const services = await buildServices();
    const order = await createOrder(services.orders);
    // Đơn lỗi tách: ghi lỗi phân tách lên đơn qua đường sửa đơn có sẵn.
    await services.orders.update(
      order.id,
      {
        address: {
          splitError: {
            code: 'province-not-found',
            message: 'Không xác định được tỉnh/thành phố.',
          },
        },
      },
      DISPATCHER,
    );
    // Hàng chờ chia ở tab Phân chia đơn: đơn đã chuyển mà chưa có phân
    // đơn telesale đang hoạt động (đúng bộ lọc web dùng).
    const waitingRouted = async (): Promise<string[]> => {
      const orders = await services.orders.list();
      const routed = orders.filter(
        (item) => item.routedToCskhAt !== null,
      );
      const active = await services.assignments.list({ kind: 'telesale' });
      const activeOrderIds = new Set(
        active
          .filter(
            (item) =>
              item.status === 'Chờ xử lý' || item.status === 'Đang xử lý',
          )
          .map((item) => item.orderId),
      );
      return routed
        .filter((item) => !activeOrderIds.has(item.id))
        .map((item) => item.id);
    };
    expect(await waitingRouted()).toEqual([]);
    await services.orders.routeToCskh(order.id, DISPATCHER);
    expect(await waitingRouted()).toEqual([order.id]);
    // Điều phối viên chia tay cho Lan: đơn có phân đơn đang hoạt động thì
    // không còn ở hàng chờ chia nữa.
    const assignment = await services.assignments.create(
      { orderId: order.id, kind: 'telesale', assignedTo: 'lan' },
      DISPATCHER,
    );
    expect(assignment.status).toBe('Chờ xử lý');
    expect(await waitingRouted()).toEqual([]);
    // Luật pending-first có sẵn: next() của đúng Lan trả đơn này trước.
    const telesale = new TelesaleService(
      services.orders,
      services.assignments,
      services.audit,
    );
    const next = await telesale.next(CSKH_LAN);
    expect(next.existing).toBe(true);
    expect(next.assignment?.id).toBe(assignment.id);
    expect(next.assignment?.orderId).toBe(order.id);
  });
});
