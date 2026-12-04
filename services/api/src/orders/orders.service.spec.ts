// SPDX-License-Identifier: Apache-2.0
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AddressService } from '../address/address.service';
import { ApprovalService } from '../approvals/approval.service';
import {
  InMemoryApprovalStore,
  PostgresApprovalStore,
} from '../approvals/approval.store';
import { AuditService } from '../audit/audit.service';
import { PostgresAuditStore } from '../audit/audit.store';
import type { Caller } from '../auth/auth.types';
import { ChannelsService } from '../channels/channel.service';
import {
  InMemoryChannelStore,
  PostgresChannelStore,
} from '../channels/channel.store';
import { CustomersService } from '../customers/customer.service';
import {
  InMemoryCustomerStore,
  PostgresCustomerStore,
} from '../customers/customer.store';
import { DbService } from '../db/db.service';
import {
  IdSequenceService,
  PostgresIdSequenceStore,
} from '../db/id-sequence';
import { createTestDbService } from '../db/test-helpers';
import { InventoryService } from '../inventory/inventory.service';
import { OutboxService } from '../outbox/outbox.service';
import {
  InMemoryOutboxStore,
  PostgresOutboxStore,
} from '../outbox/outbox.store';
import type { NewOutboxEvent } from '../outbox/outbox.types';
import type { Queryable } from '../db/db.types';
import { PostgresInventoryStore } from '../inventory/inventory.store';
import type { Return } from '../returns/return.types';
import { ShipmentsService } from '../shipments/shipment.service';
import { InMemoryShipmentStore } from '../shipments/shipment.store';
import { DriversService } from '../drivers/driver.service';
import { InMemoryDriverStore } from '../drivers/driver.store';
import { VehiclesService } from '../vehicles/vehicle.service';
import { InMemoryVehicleStore } from '../vehicles/vehicle.store';
import { WorkflowInstanceService } from '../workflow/instance.service';
import {
  InMemoryWorkflowInstanceStore,
  PostgresWorkflowInstanceStore,
} from '../workflow/instance.store';
import { WorkflowService } from '../workflow/workflow.service';
import type { OrderShipmentEvidence } from './order-shipment-gate';
import type { OrderReturnGate } from './order-return-gate';
import { OrdersService, stockEffectForClose } from './orders.service';
import { InMemoryOrderStore, PostgresOrderStore } from './orders.store';
import type { Order } from './orders.types';
import type { GeocodeService } from '../address/geocode.service';
import { RestrictedGuardAdapter } from '../restricted-flags/restricted-guard.adapter';
import { InMemoryRestrictedFlagStore } from '../restricted-flags/restricted-flag.store';
import type { RestrictedFlag } from '../restricted-flags/restricted-flag.types';
import { InMemoryReturnStore } from '../returns/return.store';

// Outbox giả có công tắc lỗi để kiểm tra rollback transaction.
class ToggleOutboxStore extends InMemoryOutboxStore {
  fail = false;

  override async append(
    input: NewOutboxEvent,
    _client?: Queryable,
  ) {
    if (this.fail) {
      throw new Error('outbox down');
    }
    return super.append(input);
  }
}

async function buildServices(options: {
  withReturnGate?: boolean;
  withRestrictedGuard?: boolean;
  // Geocode giả: test đếm số lần gọi và trả tọa độ cố định, không gọi
  // mạng thật. Không truyền thì service không có geocode, đơn không có
  // tọa độ.
  geocode?: GeocodeService;
} = {}): Promise<{
  orders: OrdersService;
  orderStore: InMemoryOrderStore;
  audit: AuditService;
  inventory: InventoryService;
  instances: WorkflowInstanceService;
  approvals: ApprovalService;
  shipments: ShipmentsService;
  vehicles: VehiclesService;
  drivers: DriversService;
  channels: ChannelsService;
  customers: CustomersService;
  workflow: WorkflowService;
  address: AddressService;
  // Cổng bằng chứng dùng stub đổi được, để kiểm thử rào chắn trực tiếp
  // mà không cần tạo shipment thật.
  evidence: OrderShipmentEvidence[];
  // Kho trả hàng giả cho cổng trả hàng: test ghi trả hàng vào đây, cổng
  // đọc lại như kho thật.
  returns: Map<string, Return>;
  // Kho cờ hạn chế và kho trả hàng cho cổng chặn khách hạn chế: test ghi
  // cờ/đơn/trả hàng vào đây, cổng đọc lại như kho thật.
  flagStore: InMemoryRestrictedFlagStore;
  returnStore: InMemoryReturnStore;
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
  const customers = new CustomersService(
    audit,
    new InMemoryCustomerStore(),
  );
  await customers.onModuleInit();
  // Cổng bằng chứng dùng stub đổi được (để kiểm thử rào chắn trực tiếp)
  // GỘP với kho shipment thật, để chuyển đơn theo sự kiện shipment thật
  // cũng thấy bằng chứng vừa lưu.
  const evidence: OrderShipmentEvidence[] = [];
  const shipmentStore = new InMemoryShipmentStore();
  const gate = {
    findByOrderId: async (orderId: string) => {
      const fromStore = await shipmentStore.findByOrderId(orderId);
      return [
        ...fromStore.map((shipment) => ({
          status: shipment.status,
          proofPhotoKey: shipment.proofPhotoKey,
        })),
        ...evidence,
      ];
    },
  };
  // Cổng trả hàng dùng stub đổi được: test ghi trả hàng vào Map, cổng
  // đọc lại như kho thật, không cần tạo trả hàng qua service.
  const returns = new Map<string, Return>();
  const returnGate: OrderReturnGate = {
    findById: async (id: string) => returns.get(id) ?? null,
  };
  const orderStore = new InMemoryOrderStore();
  // Kho cờ hạn chế và kho trả hàng cho cổng chặn khách hạn chế.
  const flagStore = new InMemoryRestrictedFlagStore();
  const returnStore = new InMemoryReturnStore();
  const restrictedGuard = new RestrictedGuardAdapter(
    flagStore,
    orderStore,
    returnStore,
  );
  const orders = new OrdersService(
    workflow,
    audit,
    inventory,
    address,
    instances,
    approvals,
    orderStore,
    gate,
    channels,
    customers,
    // Cổng trả hàng dùng stub đổi được (để kiểm thử đóng đơn bằng
    // returnId); withReturnGate false thì dựng service không có cổng, để
    // kiểm thử chặn khi thiếu cổng.
    options.withReturnGate === false ? undefined : returnGate,
    undefined, // drivers: kiểm tra chặn không cần tra tài xế
    undefined, // db: kiểm thử dùng kho bộ nhớ
    undefined, // outbox: kiểm thử dùng kho bộ nhớ
    undefined, // idSequence: kiểm thử dùng dãy DH- trong bộ nhớ
    options.withRestrictedGuard === true ? restrictedGuard : undefined,
    options.geocode,
  );
  // Xe và tài xế dùng chung cho ShipmentsService: dispatch chỉ nhận xe
  // thật và tài xế thật nên kiểm thử điều xe phải tạo xe và tài xế trước,
  // giống chạy thật qua mô-đun.
  const vehicles = new VehiclesService(audit, new InMemoryVehicleStore());
  await vehicles.onModuleInit();
  const drivers = new DriversService(
    audit,
    new InMemoryDriverStore(),
    vehicles,
  );
  await drivers.onModuleInit();
  const shipments = new ShipmentsService(
    orders,
    audit,
    workflow,
    shipmentStore,
    vehicles,
    drivers,
  );
  return {
    orders,
    orderStore,
    audit,
    inventory,
    instances,
    approvals,
    shipments,
    vehicles,
    drivers,
    channels,
    customers,
    workflow,
    address,
    evidence,
    returns,
    flagStore,
    returnStore,
  };
}

function createInput(key: string) {
  return {
    idempotencyKey: key,
    customer: 'Hộ nước mắm A',
    channelId: 'K-1001',
    items: [{ sku: 'NM-40', quantity: 2 }],
    address: {
      province: 'Hà Nội',
      ward: 'Phường Hai Bà Trưng',
      street: 'Số 8 phố Hàng Bè',
    },
    actor: 'son',
    role: 'Điều phối viên',
  };
}

// Đưa đơn tới trạng thái Đã giao bằng bằng chứng shipment giả, để kiểm
// thử đóng đơn. Dùng chung cho các test đóng đơn bằng returnId.
async function driveToDelivered(
  services: { orders: OrdersService; evidence: OrderShipmentEvidence[] },
  key: string,
): Promise<string> {
  const { orders, evidence } = services;
  const order = await orders.create(createInput(key), COORDINATOR);
  for (const step of [
    { to: 'Đã kiểm tra', caller: COORDINATOR },
    { to: 'Chờ kho', caller: COORDINATOR },
    { to: 'Đang đóng gói', caller: WAREHOUSE },
    { to: 'Chờ điều xe', caller: WAREHOUSE },
  ]) {
    await orders.transition(order.id, { to: step.to }, step.caller);
  }
  evidence.push({ status: 'Đang giao', proofPhotoKey: null });
  await orders.transition(order.id, { to: 'Đang giao' }, COORDINATOR);
  evidence.push({
    status: 'Đã giao',
    proofPhotoKey: 'chung-tu/DH-1001/anh-giao.jpg',
  });
  await orders.transition(order.id, { to: 'Đã giao' }, DRIVER);
  return order.id;
}

// Ghi 1 trả hàng giả vào kho của cổng trả hàng, để kiểm thử đóng đơn
// bằng returnId mà không cần tạo trả hàng qua service.
function seedReturn(
  returns: Map<string, Return>,
  id: string,
  orderId: string,
  status: Return['status'],
): Return {
  const ret: Return = {
    id,
    orderId,
    reason: 'Khách trả vì vỡ 1 chai',
    status,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  returns.set(id, ret);
  return ret;
}

const COORDINATOR: Caller = {
  userId: 'user-son',
  username: 'son',
  roles: ['Điều phối viên'],
};
const WAREHOUSE: Caller = {
  userId: 'user-minh',
  username: 'minh',
  roles: ['Nhân viên kho'],
};
const DRIVER: Caller = {
  userId: 'user-nam',
  username: 'nam',
  roles: ['Tài xế'],
};
const MANAGER: Caller = {
  userId: 'user-quanly',
  username: 'quan-ly',
  roles: ['Quản lý'],
};
const CSKH: Caller = {
  userId: 'user-lan',
  username: 'lan',
  roles: ['Nhân viên chăm sóc khách hàng'],
};

describe('OrdersService', () => {
  it('tạo đơn ở trạng thái Mới tạo, ghi lịch sử và audit', async () => {
    const { orders, audit, instances } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    expect(order.id).toBe('DH-1001');
    expect(order.state).toBe('Mới tạo');
    expect(order.workflowInstanceId).toBe('WF-1001');
    const instance = await instances.findByBusinessKey('order-flow', 'DH-1001');
    expect(instance?.currentState).toBe('Mới tạo');
    expect(instance?.status).toBe('active');
    expect(order.history).toHaveLength(1);
    expect(order.history[0]).toMatchObject({ from: null, to: 'Mới tạo' });
    expect(await audit.getAll()).toHaveLength(2);
    expect((await audit.getAll()).map((record) => record.action)).toEqual([
      'workflow.instance.started',
      'order.created',
    ]);
  });

  it('từ chối đơn trùng idempotencyKey', async () => {
    const { orders, audit } = await buildServices();
    await orders.create(createInput('key-1'), COORDINATOR);
    await expect(
      orders.create(createInput('key-1'), COORDINATOR),
    ).rejects.toThrow('đã tồn tại');
    expect(await orders.list()).toHaveLength(1);
    expect(await audit.getAll()).toHaveLength(2);
  });

  it('v3 mở vai xác nhận địa chỉ: Quản lý và Quản trị viên xác nhận được đơn đã pin v1, CSKH vẫn bị chặn', async () => {
    const services = await buildServices();
    const order = await services.orders.create(
      createInput('key-v3-roles'),
      COORDINATOR,
    );
    expect(order.state).toBe('Mới tạo');
    // Đơn pin v1 (bản active mặc định là bản thấp nhất); kích hoạt v3.
    services.workflow.setActiveVersion('order-flow', '3');
    const ADMIN: Caller = {
      userId: 'user-admin',
      username: 'admin',
      roles: ['Quản trị viên'],
    };
    const checked = await services.orders.transition(
      order.id,
      { to: 'Đã kiểm tra' },
      MANAGER,
    );
    expect(checked.state).toBe('Đã kiểm tra');
    const stocked = await services.orders.transition(
      order.id,
      { to: 'Chờ kho' },
      ADMIN,
    );
    expect(stocked.state).toBe('Chờ kho');
    // CSKH thuần vẫn bị chặn ở cả 2 chuyển.
    const order2 = await services.orders.create(
      createInput('key-v3-roles-2'),
      COORDINATOR,
    );
    await expect(
      services.orders.transition(order2.id, { to: 'Đã kiểm tra' }, CSKH),
    ).rejects.toThrow('một trong các vai');
    expect((await services.orders.findOne(order2.id)).state).toBe('Mới tạo');
  });

  it('đơn đi tròn 9 trạng thái tới Hoàn', async () => {
    const { orders, audit, instances, shipments, vehicles, drivers } =
      await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    const steps: Array<{
      to: string;
      caller: Caller;
    }> = [
      { to: 'Đã kiểm tra', caller: COORDINATOR },
      { to: 'Chờ kho', caller: COORDINATOR },
      { to: 'Đang đóng gói', caller: WAREHOUSE },
      { to: 'Chờ điều xe', caller: WAREHOUSE },
    ];
    let current = order;
    for (const step of steps) {
      current = await orders.transition(current.id, { to: step.to }, step.caller);
    }
    // Hai chuyển qua vùng giao hàng đi qua shipment: điều xe rồi giao hàng
    // có bằng chứng, đơn đi theo từng bước.
    const shipment = await shipments.create({ orderId: order.id }, COORDINATOR);
    const vehicle = await vehicles.create(
      { plate: '29A-12345', type: 'Xe máy' },
      COORDINATOR,
    );
    // Tài xế username 'nam' khớp caller DRIVER dùng lúc giao hàng, để
    // kiểm tra quyền sở hữu thấy đúng người gọi.
    const driver = await drivers.create(
      { name: 'Nam', phone: '0901234567', username: 'nam' },
      COORDINATOR,
    );
    await shipments.dispatch(
      shipment.id,
      { driverId: driver.id, vehicleId: vehicle.id },
      COORDINATOR,
    );
    current = await orders.findOne(order.id);
    expect(current.state).toBe('Đang giao');
    await shipments.deliver(
      shipment.id,
      { proofPhotoKey: 'chung-tu/DH-1001/anh-giao.jpg' },
      DRIVER,
    );
    current = await orders.findOne(order.id);
    expect(current.state).toBe('Đã giao');
    current = await orders.transition(
      current.id,
      { to: 'Hoàn', handling: 'Đối soát xong, khách giữ hàng' },
      COORDINATOR,
    );
    expect(current.state).toBe('Hoàn');
    expect(current.history).toHaveLength(8);
    // 2 lúc tạo + 4 chuyển đầu + tạo xe 1 + tạo tài xế 1 + tạo shipment 1
    // + điều xe 2 (shipment + chuyển đơn) + giao hàng 2 (shipment +
    // chuyển đơn) + đóng đơn 1.
    expect(await audit.getAll()).toHaveLength(14);
    expect((await audit.verify()).valid).toBe(true);
    const instance = await instances.findByBusinessKey('order-flow', order.id);
    expect(instance?.status).toBe('completed');
    expect(instance?.history).toHaveLength(8);
    expect(instance?.currentState).toBe('Hoàn');
  });

  it('chuyển sang Đang giao thiếu shipment thì chặn 409, có shipment đang giao thì qua', async () => {
    const { orders, audit, evidence } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    for (const step of [
      { to: 'Đã kiểm tra', caller: COORDINATOR },
      { to: 'Chờ kho', caller: COORDINATOR },
      { to: 'Đang đóng gói', caller: WAREHOUSE },
      { to: 'Chờ điều xe', caller: WAREHOUSE },
    ]) {
      await orders.transition(order.id, { to: step.to }, step.caller);
    }
    await expect(
      orders.transition(order.id, { to: 'Đang giao' }, COORDINATOR),
    ).rejects.toThrow('chưa điều xe');
    expect((await orders.findOne(order.id)).state).toBe('Chờ điều xe');
    const denied = (await audit.getAll()).filter(
      (record) => record.action === 'order.transition.denied',
    );
    expect(denied).toHaveLength(1);
    // Shipment chỉ ở Chờ điều xe thì vẫn chưa đủ: cần shipment Đang giao.
    evidence.push({ status: 'Chờ điều xe', proofPhotoKey: null });
    await expect(
      orders.transition(order.id, { to: 'Đang giao' }, COORDINATOR),
    ).rejects.toThrow('chưa điều xe');
    evidence.push({ status: 'Đang giao', proofPhotoKey: null });
    const moved = await orders.transition(
      order.id,
      { to: 'Đang giao' },
      COORDINATOR,
    );
    expect(moved.state).toBe('Đang giao');
  });

  it('chuyển sang Đã giao thiếu shipment đã giao có bằng chứng thì chặn 409', async () => {
    const { orders, audit, evidence } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    for (const step of [
      { to: 'Đã kiểm tra', caller: COORDINATOR },
      { to: 'Chờ kho', caller: COORDINATOR },
      { to: 'Đang đóng gói', caller: WAREHOUSE },
      { to: 'Chờ điều xe', caller: WAREHOUSE },
    ]) {
      await orders.transition(order.id, { to: step.to }, step.caller);
    }
    evidence.push({ status: 'Đang giao', proofPhotoKey: null });
    await orders.transition(order.id, { to: 'Đang giao' }, COORDINATOR);
    // Shipment đang giao nhưng chưa giao xong thì chưa đủ.
    await expect(
      orders.transition(order.id, { to: 'Đã giao' }, DRIVER),
    ).rejects.toThrow('chưa có bằng chứng giao hàng');
    // Shipment đã giao nhưng không có ảnh bằng chứng thì vẫn chặn.
    evidence.push({ status: 'Đã giao', proofPhotoKey: null });
    await expect(
      orders.transition(order.id, { to: 'Đã giao' }, DRIVER),
    ).rejects.toThrow('chưa có bằng chứng giao hàng');
    const denied = (await audit.getAll()).filter(
      (record) => record.action === 'order.transition.denied',
    );
    expect(denied).toHaveLength(2);
    evidence.push({
      status: 'Đã giao',
      proofPhotoKey: 'chung-tu/DH-1001/anh-giao.jpg',
    });
    const moved = await orders.transition(order.id, { to: 'Đã giao' }, DRIVER);
    expect(moved.state).toBe('Đã giao');
  });

  it('hủy đơn từ Mới tạo cần có lý do', async () => {
    const { orders } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    await expect(
      orders.transition(order.id, { to: 'Hủy' }, COORDINATOR),
    ).rejects.toThrow('cần có lý do');
    const cancelled = await orders.transition(order.id, {
      to: 'Hủy',
      reason: 'Khách đổi ý',
      sourceRef: 'assistant-draft:draft-1',
    }, COORDINATOR);
    expect(cancelled.state).toBe('Hủy');
    expect(cancelled.history.at(-1)?.sourceRef).toBe(
      'assistant-draft:draft-1',
    );
  });

  it('từ chối sourceRef rỗng hoặc quá dài', async () => {
    const { orders } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    await expect(
      orders.transition(
        order.id,
        { to: 'Hủy', reason: 'Khách đổi ý', sourceRef: '' },
        COORDINATOR,
      ),
    ).rejects.toThrow('sourceRef');
    await expect(
      orders.transition(
        order.id,
        {
          to: 'Hủy',
          reason: 'Khách đổi ý',
          sourceRef: 'x'.repeat(81),
        },
        COORDINATOR,
      ),
    ).rejects.toThrow('sourceRef');
  });

  it('từ chối chuyển trái phép, đơn giữ nguyên trạng thái, có ghi audit', async () => {
    const { orders, audit } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    await expect(
      orders.transition(order.id, { to: 'Đã giao' }, COORDINATOR),
    ).rejects.toThrow('không có trong định nghĩa');
    expect((await orders.findOne(order.id)).state).toBe('Mới tạo');
    const denied = (await audit.getAll()).filter(
      (record) => record.action === 'order.transition.denied',
    );
    expect(denied).toHaveLength(1);
    expect((await audit.verify()).valid).toBe(true);
  });

  it('từ chối khi sai vai', async () => {
    const { orders } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    await expect(
      orders.transition(order.id, { to: 'Đã kiểm tra' }, DRIVER),
    ).rejects.toThrow('yêu cầu vai');
  });

  it('đơn đã đóng thì mọi chuyển đều bị chặn', async () => {
    const { orders } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    await orders.transition(order.id, {
      to: 'Hủy',
      reason: 'Khách đổi ý',
    }, COORDINATOR);
    await expect(
      orders.transition(order.id, { to: 'Mới tạo' }, COORDINATOR),
    ).rejects.toThrow('đã ở trạng thái đóng');
  });

  it('đóng gói thành công thì giữ hàng trong kho', async () => {
    const { orders, inventory } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    // Giữ hàng từ lúc tạo: kho chưa trừ, chỉ tăng số đã giữ.
    expect(await inventory.get('NM-40')).toMatchObject({
      stock: 452,
      reserved: 2,
    });
    await orders.transition(order.id, { to: 'Đã kiểm tra' }, COORDINATOR);
    await orders.transition(order.id, { to: 'Chờ kho' }, COORDINATOR);
    const packed = await orders.transition(order.id, {
      to: 'Đang đóng gói',
    }, WAREHOUSE);
    expect(packed.state).toBe('Đang đóng gói');
    // Đóng gói chuyển giữ thành xuất kho: kho trừ 2, số giữ về 0.
    expect(await inventory.get('NM-40')).toMatchObject({
      stock: 450,
      reserved: 0,
    });
  });

  it('tồn kho không đủ thì chặn ngay lúc tạo đơn, không tạo đơn', async () => {
    const { orders, inventory } = await buildServices();
    await expect(
      orders.create({
        ...createInput('key-1'),
        items: [{ sku: 'NM-40', quantity: 9999 }],
      }, COORDINATOR),
    ).rejects.toThrow('Tồn kho không đủ');
    expect(await orders.list()).toHaveLength(0);
    expect(await inventory.get('NM-40')).toMatchObject({
      stock: 452,
      reserved: 0,
    });
  });

  it('SKU không có trong kho thì chặn ngay lúc tạo đơn', async () => {
    const { orders } = await buildServices();
    await expect(
      orders.create({
        ...createInput('key-1'),
        items: [{ sku: 'XX-00', quantity: 1 }],
      }, COORDINATOR),
    ).rejects.toThrow('không có trong kho');
    expect(await orders.list()).toHaveLength(0);
  });

  it('2 đơn cùng tạo lúc kho chỉ đủ cho 1 thì đơn thứ 2 bị chặn ngay lúc tạo', async () => {
    const { orders, inventory } = await buildServices();
    // Kho NM-40 có 452: đơn đầu giữ 400 lúc tạo, đơn sau cần 100 nhưng
    // khả dụng chỉ còn 52 nên bị chặn ngay lúc tạo, không tạo đơn.
    const first = await orders.create({
      ...createInput('key-1'),
      items: [{ sku: 'NM-40', quantity: 400 }],
    }, COORDINATOR);
    await expect(
      orders.create({
        ...createInput('key-2'),
        items: [{ sku: 'NM-40', quantity: 100 }],
      }, COORDINATOR),
    ).rejects.toThrow('Tồn kho không đủ');
    expect(await orders.list()).toHaveLength(1);
    expect(await inventory.get('NM-40')).toMatchObject({
      stock: 452,
      reserved: 400,
    });
    // Đơn đầu đóng gói bình thường: giữ chuyển thành xuất kho 1 lần.
    await orders.transition(first.id, { to: 'Đã kiểm tra' }, COORDINATOR);
    await orders.transition(first.id, { to: 'Chờ kho' }, COORDINATOR);
    const packed = await orders.transition(first.id, { to: 'Đang đóng gói' }, WAREHOUSE);
    expect(packed.state).toBe('Đang đóng gói');
    expect(await inventory.get('NM-40')).toMatchObject({
      stock: 52,
      reserved: 0,
    });
  });

  it('đơn cũ chưa giữ lúc tạo thì đóng gói vẫn trừ kho như cũ (reserved không đổi)', async () => {
    const { orders, orderStore, inventory } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    await orders.transition(order.id, { to: 'Đã kiểm tra' }, COORDINATOR);
    await orders.transition(order.id, { to: 'Chờ kho' }, COORDINATOR);
    // Giả lập đơn tạo trước khi có giữ lúc tạo: gỡ cờ giữ và trả phần giữ.
    await inventory.release(order.items);
    const current = await orders.findOne(order.id);
    await orderStore.save({ ...current, stockReserved: false });
    expect(await inventory.get('NM-40')).toMatchObject({
      stock: 452,
      reserved: 0,
    });
    // Đóng gói đơn cũ chỉ trừ stock: phần của đơn cũ chưa từng nằm
    // trong reserved nên tăng reserved ở đây sẽ đếm trùng hàng đã rời
    // kệ và làm khả dụng tụt oan cho đơn sau.
    const packed = await orders.transition(order.id, { to: 'Đang đóng gói' }, WAREHOUSE);
    expect(packed.state).toBe('Đang đóng gói');
    expect(await inventory.get('NM-40')).toMatchObject({
      stock: 450,
      reserved: 0,
    });
  });

  it('hủy đơn đã giữ lúc tạo thì trả lại hàng đã giữ', async () => {
    const { orders, inventory } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    expect(await inventory.get('NM-40')).toMatchObject({
      stock: 452,
      reserved: 2,
    });
    const cancelled = await orders.transition(
      order.id,
      { to: 'Hủy', reason: 'Khách đổi ý' },
      COORDINATOR,
    );
    expect(cancelled.state).toBe('Hủy');
    expect(await inventory.get('NM-40')).toMatchObject({
      stock: 452,
      reserved: 0,
    });
  });

  it('giao xong không trừ trùng hàng đã giữ (đã xuất lúc đóng gói)', async () => {
    const services = await buildServices();
    const { orders, inventory } = services;
    const orderId = await driveToDelivered(services, 'key-1');
    expect((await orders.findOne(orderId)).state).toBe('Đã giao');
    expect(await inventory.get('NM-40')).toMatchObject({
      stock: 450,
      reserved: 0,
    });
  });

  it('hoàn đơn đã giao thì cộng lại stock', async () => {
    const services = await buildServices();
    const { orders, inventory } = services;
    const orderId = await driveToDelivered(services, 'key-1');
    // Đóng gói đã trừ kho 2, hoàn hàng trả lại đúng 2.
    expect(await inventory.get('NM-40')).toMatchObject({
      stock: 450,
      reserved: 0,
    });
    const done = await orders.transition(
      orderId,
      { to: 'Hoàn', handling: 'Khách trả vì vỡ 1 chai' },
      COORDINATOR,
    );
    expect(done.state).toBe('Hoàn');
    expect(await inventory.get('NM-40')).toMatchObject({
      stock: 452,
      reserved: 0,
    });
  });

  it('hoàn đơn rồi thì chuyển nữa bị chặn, stock không cộng trùng', async () => {
    const services = await buildServices();
    const { orders, inventory } = services;
    const orderId = await driveToDelivered(services, 'key-1');
    await orders.transition(
      orderId,
      { to: 'Hoàn', handling: 'Khách trả vì vỡ 1 chai' },
      COORDINATOR,
    );
    expect(await inventory.get('NM-40')).toMatchObject({
      stock: 452,
      reserved: 0,
    });
    await expect(
      orders.transition(
        orderId,
        { to: 'Hoàn', handling: 'Trả lần nữa' },
        COORDINATOR,
      ),
    ).rejects.toThrow('đã ở trạng thái đóng');
    expect(await inventory.get('NM-40')).toMatchObject({
      stock: 452,
      reserved: 0,
    });
  });

  it('stockEffectForClose quyết định đúng tác dụng kho khi đóng đơn', () => {
    // Hủy trước đóng gói mà đơn có cờ giữ: chỉ trả phần giữ.
    expect(stockEffectForClose('Mới tạo', 'Hủy', true)).toEqual({
      release: true,
      restock: false,
    });
    expect(stockEffectForClose('Chờ kho', 'Hủy', true)).toEqual({
      release: true,
      restock: false,
    });
    // Hủy sau đóng gói: hàng đã trừ khỏi kệ nên cộng lại stock.
    for (const from of ['Đang đóng gói', 'Chờ điều xe', 'Đang giao']) {
      expect(stockEffectForClose(from, 'Hủy', false)).toEqual({
        release: false,
        restock: true,
      });
    }
    // Hoàn hàng: chỉ từ Đã giao mới cộng lại stock.
    expect(stockEffectForClose('Đã giao', 'Hoàn', false)).toEqual({
      release: false,
      restock: true,
    });
    // Hủy đơn đã giao không cộng lại (hàng đang ở tay khách, trả hàng
    // về kho là việc của Hoàn); hủy đơn chưa giữ chưa đóng gói thì
    // không động kho.
    expect(stockEffectForClose('Đã giao', 'Hủy', false)).toEqual({
      release: false,
      restock: false,
    });
    expect(stockEffectForClose('Mới tạo', 'Hủy', false)).toEqual({
      release: false,
      restock: false,
    });
    expect(stockEffectForClose('Chờ kho', 'Hủy', false)).toEqual({
      release: false,
      restock: false,
    });
  });

  it('đổi mặt hàng thì trả phần giữ cũ, đóng gói giữ lại theo mặt hàng mới', async () => {
    const { orders, inventory } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    const updated = await orders.update(
      order.id,
      { items: [{ sku: 'NM-40', quantity: 5 }] },
      COORDINATOR,
    );
    expect(updated.items).toEqual([{ sku: 'NM-40', quantity: 5 }]);
    expect(updated.stockReserved).toBe(false);
    expect(await inventory.get('NM-40')).toMatchObject({
      stock: 452,
      reserved: 0,
    });
    await orders.transition(order.id, { to: 'Đã kiểm tra' }, COORDINATOR);
    await orders.transition(order.id, { to: 'Chờ kho' }, COORDINATOR);
    // Đóng gói lại: giữ theo mặt hàng mới — đơn không còn cờ giữ lúc
    // tạo nên đóng gói như đơn cũ, chỉ trừ stock, reserved không đổi.
    const packed = await orders.transition(order.id, { to: 'Đang đóng gói' }, WAREHOUSE);
    expect(packed.state).toBe('Đang đóng gói');
    expect(await inventory.get('NM-40')).toMatchObject({
      stock: 447,
      reserved: 0,
    });
  });

  it('tạo đơn lưu mức tin cậy địa chỉ tính từ địa chỉ', async () => {
    const { orders } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    expect(order.addressTrust).toBe(100);
    expect(order.addressLevel).toBe('Tin cậy cao');
  });

  it('tạo đơn có phone và deadline, total tính từ giá tồn kho', async () => {
    const { orders, audit } = await buildServices();
    const order = await orders.create(
      {
        ...createInput('key-1'),
        phone: ' 0901234567 ',
        deadline: '2026-11-20T10:00:00.000Z',
        items: [{ sku: 'NM-25', quantity: 2 }],
      },
      COORDINATOR,
    );
    expect(order.phone).toBe('0901234567');
    expect(order.deadline).toBe('2026-11-20T10:00:00.000Z');
    // NM-25 93000 x 2 = 186000.
    expect(order.total).toBe(186000);
    expect(await audit.getAll()).toHaveLength(2);
  });

  it('tạo đơn không có phone/deadline thì null, total tính từ items', async () => {
    const { orders } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    expect(order.phone).toBeNull();
    expect(order.deadline).toBeNull();
    // NM-40 142000 x 2 = 284000.
    expect(order.total).toBe(284000);
    const blank = await orders.create(
      {
        ...createInput('key-2'),
        phone: '   ',
        deadline: '',
      },
      COORDINATOR,
    );
    expect(blank.phone).toBeNull();
    expect(blank.deadline).toBeNull();
    expect(blank.total).toBe(284000);
  });

  it('deadline sai thì 400, đơn không được tạo', async () => {
    const { orders } = await buildServices();
    await expect(
      orders.create(
        { ...createInput('key-1'), deadline: 'không phải ngày' },
        COORDINATOR,
      ),
    ).rejects.toThrow('không parse được');
    expect(await orders.list()).toHaveLength(0);
  });

  it('đơn chứa SKU không giá thì total chỉ tính phần có giá', async () => {
    const { orders, inventory } = await buildServices();
    // Seed nay không còn SKU nào chưa có giá, nên tạo 1 SKU chưa có giá
    // ngay trong test để giữ bao phủ cho nhánh (unitPrice ?? 0).
    await inventory.create(
      { sku: 'XX-00', name: 'Hàng chưa có giá', unit: 'cái', stock: 10 },
      COORDINATOR,
    );
    const order = await orders.create(
      {
        ...createInput('key-1'),
        items: [
          { sku: 'NM-25', quantity: 1 },
          { sku: 'XX-00', quantity: 2 },
        ],
      },
      COORDINATOR,
    );
    // NM-25 93000 x 1 + XX-00 chưa có giá x 2 = 93000.
    expect(order.total).toBe(93000);
  });

  it('địa chỉ yếu thì chặn ngay ở chuyển sang Đã kiểm tra', async () => {
    const { orders, audit } = await buildServices();
    const order = await orders.create({
      ...createInput('key-1'),
      address: { province: 'Hà Nội' },
    }, COORDINATOR);
    expect(order.addressTrust).toBe(30);
    await expect(
      orders.transition(order.id, { to: 'Đã kiểm tra' }, COORDINATOR),
    ).rejects.toThrow('chưa đạt tối thiểu');
    expect((await orders.findOne(order.id)).state).toBe('Mới tạo');
    const denied = (await audit.getAll()).filter(
      (record) => record.action === 'order.transition.denied',
    );
    expect(denied).toHaveLength(1);
  });

  it('đơn không có địa chỉ thì chặn ngay ở chuyển sang Đã kiểm tra', async () => {
    const { orders } = await buildServices();
    const order = await orders.create({
      ...createInput('key-1'),
      address: undefined,
    }, COORDINATOR);
    expect(order.addressTrust).toBeNull();
    await expect(
      orders.transition(order.id, { to: 'Đã kiểm tra' }, COORDINATOR),
    ).rejects.toThrow('chưa có địa chỉ');
    expect((await orders.findOne(order.id)).state).toBe('Mới tạo');
  });

  it('đơn Mới tạo cũ còn phần đã tách thì gom về chuỗi thô, bỏ tin cậy', async () => {
    const { orders, orderStore } = await buildServices();
    const good = await orders.create(createInput('key-1'), COORDINATOR);
    expect(good.addressTrust).toBe(100);
    // Giả lập đơn cũ lưu sẵn trong DB: đơn Mới tạo nhưng còn phần địa chỉ
    // đã tách (phường trước sáp nhập) và điểm lưu sẵn 100.
    // Ghi thẳng qua kho để không đi qua đường tạo/cập nhật (đường đó chấm
    // lại điểm ngay nên không tạo được trạng thái cũ này).
    const stored = await orderStore.findById(good.id);
    expect(stored).not.toBeNull();
    stored!.address = {
      province: 'Hà Nội',
      district: 'Quận Hai Bà Trưng',
      ward: 'Phường Phạm Đình Hổ',
      street: 'Số 12 phố Hàng Bè',
    };
    stored!.addressTrust = 100;
    stored!.addressLevel = 'Tin cậy cao';
    await orderStore.save(stored!);
    expect((await orders.findOne(good.id)).addressTrust).toBe(100);

    const fixed = await orders.rescoreAddressTrust();
    expect(fixed).toBe(1);
    const rescored = await orders.findOne(good.id);
    expect(rescored.address).toEqual({
      raw: 'Số 12 phố Hàng Bè, Phường Phạm Đình Hổ, Quận Hai Bà Trưng, Hà Nội',
    });
    expect(rescored.addressTrust).toBeNull();
    expect(rescored.addressLevel).toBeNull();
    // Chạy lại thì không còn gì để sửa (idempotent).
    expect(await orders.rescoreAddressTrust()).toBe(0);
  });

  it('đơn Đã kiểm tra dùng phường cũ tách thành nhiều phường mới thì giữ điểm thấp để sửa tay', async () => {
    const { orders, orderStore } = await buildServices();
    const good = await orders.create(createInput('key-1'), COORDINATOR);
    await orders.transition(good.id, { to: 'Đã kiểm tra' }, COORDINATOR);
    expect((await orders.findOne(good.id)).state).toBe('Đã kiểm tra');
    // Giả lập đơn cũ: phường Phạm Đình Hổ tách thành Cửa Nam (một phần) và
    // Hai Bà Trưng (chủ yếu), không sửa tự động được, điểm lưu sẵn vẫn 100.
    const stored = await orderStore.findById(good.id);
    stored!.address = {
      province: 'Hà Nội',
      district: 'Quận Hai Bà Trưng',
      ward: 'Phường Phạm Đình Hổ',
      street: 'Số 12 phố Hàng Bè',
    };
    stored!.addressTrust = 100;
    stored!.addressLevel = 'Tin cậy cao';
    await orderStore.save(stored!);

    const fixed = await orders.rescoreAddressTrust();
    expect(fixed).toBe(1);
    const rescored = await orders.findOne(good.id);
    expect(rescored.address!.ward).toBe('Phường Phạm Đình Hổ');
    expect(rescored.addressTrust).toBe(70);
    expect(rescored.addressLevel).toBe('Cần lưu ý');
    expect(await orders.rescoreAddressTrust()).toBe(0);
  });

  it('đơn Đã kiểm tra dùng phường cũ sáp nhập toàn bộ thì sửa sang phường mới', async () => {
    const { orders, orderStore } = await buildServices();
    const good = await orders.create(createInput('key-1'), COORDINATOR);
    await orders.transition(good.id, { to: 'Đã kiểm tra' }, COORDINATOR);
    // Giả lập đơn cũ: phường Trần Hưng Đạo (Hoàn Kiếm) sáp nhập toàn bộ
    // thành Cửa Nam, điểm lưu sẵn vẫn 100.
    const stored = await orderStore.findById(good.id);
    stored!.address = {
      province: 'Hà Nội',
      district: 'Quận Hoàn Kiếm',
      ward: 'Phường Trần Hưng Đạo',
      street: 'Số 5 phố Trần Hưng Đạo',
    };
    stored!.addressTrust = 100;
    stored!.addressLevel = 'Tin cậy cao';
    await orderStore.save(stored!);

    const fixed = await orders.rescoreAddressTrust();
    expect(fixed).toBe(1);
    const rescored = await orders.findOne(good.id);
    expect(rescored.address!.ward).toBe('Phường Cửa Nam');
    expect(rescored.addressTrust).toBe(100);
    expect(rescored.addressLevel).toBe('Tin cậy cao');
    expect(await orders.rescoreAddressTrust()).toBe(0);
  });

  it('đơn Đã kiểm tra dùng phường cũ ở Hải Phòng thì sửa sang phường mới', async () => {
    const { orders, orderStore } = await buildServices();
    const good = await orders.create(createInput('key-1'), COORDINATOR);
    await orders.transition(good.id, { to: 'Đã kiểm tra' }, COORDINATOR);
    // Giả lập đơn cũ: phường Hoàng Văn Thụ (Hồng Bàng) sáp nhập toàn bộ
    // thành Hồng Bàng, điểm lưu sẵn vẫn 100.
    const stored = await orderStore.findById(good.id);
    stored!.address = {
      province: 'Hải Phòng',
      district: 'Quận Hồng Bàng',
      ward: 'Phường Hoàng Văn Thụ',
      street: 'Số 20 phố Hoàng Văn Thụ',
    };
    stored!.addressTrust = 100;
    stored!.addressLevel = 'Tin cậy cao';
    await orderStore.save(stored!);

    const fixed = await orders.rescoreAddressTrust();
    expect(fixed).toBe(1);
    const rescored = await orders.findOne(good.id);
    expect(rescored.address!.ward).toBe('Phường Hồng Bàng');
    expect(rescored.addressTrust).toBe(100);
    expect(await orders.rescoreAddressTrust()).toBe(0);
  });

  it('đơn Đã kiểm tra dùng phường giả trong seed cũ thì sửa theo seed đã sửa', async () => {
    const { orders, orderStore } = await buildServices();
    const good = await orders.create(createInput('hist-order-9'), COORDINATOR);
    await orders.transition(good.id, { to: 'Đã kiểm tra' }, COORDINATOR);
    // Giả lập đơn cũ: phường giả "Phường Không Có" (không có thật), điểm
    // lưu sẵn 60. Tệp seed đã sửa đổi sang Cửa Nam.
    const stored = await orderStore.findById(good.id);
    stored!.address = {
      province: 'Hà Nội',
      ward: 'Phường Không Có',
      street: 'Số 12 ngõ 34 phố Hàng Bè',
    };
    stored!.addressTrust = 60;
    stored!.addressLevel = 'Rủi ro cao';
    await orderStore.save(stored!);

    const fixed = await orders.rescoreAddressTrust();
    expect(fixed).toBe(1);
    const rescored = await orders.findOne(good.id);
    expect(rescored.address!.ward).toBe('Phường Cửa Nam');
    expect(rescored.addressTrust).toBe(100);
    expect(await orders.rescoreAddressTrust()).toBe(0);
  });

  it('tạo đơn bằng chuỗi thô thì chỉ lưu nguyên văn, chưa tách, chưa chấm điểm', async () => {
    const { orders } = await buildServices();
    const order = await orders.create({
      ...createInput('key-1'),
      address: {
        raw: 'Số 12 ngõ 34 phố Hàng Bè, p. trần hưng đạo, q. hoàn kiếm, hà nội',
      },
    }, COORDINATOR);
    expect(order.address).toEqual({
      raw: 'Số 12 ngõ 34 phố Hàng Bè, p. trần hưng đạo, q. hoàn kiếm, hà nội',
    });
    expect(order.addressTrust).toBeNull();
    expect(order.addressLevel).toBeNull();
  });

  it('chuỗi thô không xác định được thì vẫn chỉ lưu nguyên văn, chưa chấm điểm', async () => {
    const { orders } = await buildServices();
    const order = await orders.create({
      ...createInput('key-1'),
      address: { raw: 'Phường Không Có, Hà Nội' },
    }, COORDINATOR);
    expect(order.address).toEqual({ raw: 'Phường Không Có, Hà Nội' });
    expect(order.addressTrust).toBeNull();
  });

  it('ghi lỗi phân tách thì giữ nguyên địa chỉ + điểm tin cậy, chỉ thêm lỗi', async () => {
    const { orders } = await buildServices();
    const order = await orders.create({
      ...createInput('key-1'),
      address: { raw: 'Phường Không Có, Hà Nội' },
    }, COORDINATOR);
    const splitError = {
      code: 'ward-not-in-province' as const,
      message: "Phường 'Phường Không Có' không có trong tỉnh 'Hà Nội'.",
    };
    const updated = await orders.update(
      order.id,
      { address: { splitError } },
      COORDINATOR,
    );
    expect(updated.address).toEqual({
      raw: 'Phường Không Có, Hà Nội',
      splitError,
    });
    expect(updated.addressTrust).toBeNull();
    // Sửa lại địa chỉ bằng phần đã tách thì xóa lỗi và chấm điểm lại.
    const fixed = await orders.update(
      order.id,
      { address: { province: 'Hà Nội', ward: 'Phường Cửa Nam', street: 'Số 12 ngõ 34 phố Hàng Bè' } },
      COORDINATOR,
    );
    expect(fixed.address).toEqual({
      province: 'Hà Nội',
      ward: 'Phường Cửa Nam',
      street: 'Số 12 ngõ 34 phố Hàng Bè',
    });
    expect(fixed.addressTrust).toBe(100);
  });

  it('đóng đơn thiếu hướng xử lý thì báo 400, có thì ghi vào lịch sử', async () => {
    const { orders, audit, shipments, vehicles, drivers } =
      await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    const steps: Array<{ to: string; caller: Caller }> = [
      { to: 'Đã kiểm tra', caller: COORDINATOR },
      { to: 'Chờ kho', caller: COORDINATOR },
      { to: 'Đang đóng gói', caller: WAREHOUSE },
      { to: 'Chờ điều xe', caller: WAREHOUSE },
    ];
    let current = order;
    for (const step of steps) {
      current = await orders.transition(
        current.id,
        { to: step.to },
        step.caller,
      );
    }
    const shipment = await shipments.create({ orderId: order.id }, COORDINATOR);
    const vehicle = await vehicles.create(
      { plate: '29A-12345', type: 'Xe máy' },
      COORDINATOR,
    );
    const driver = await drivers.create(
      { name: 'Nam', phone: '0901234567', username: 'nam' },
      COORDINATOR,
    );
    await shipments.dispatch(
      shipment.id,
      { driverId: driver.id, vehicleId: vehicle.id },
      COORDINATOR,
    );
    await shipments.deliver(
      shipment.id,
      { proofPhotoKey: 'chung-tu/DH-1001/anh-giao.jpg' },
      DRIVER,
    );
    current = await orders.findOne(order.id);
    expect(current.state).toBe('Đã giao');
    await expect(
      orders.transition(current.id, { to: 'Hoàn' }, COORDINATOR),
    ).rejects.toThrow('hướng xử lý');
    const done = await orders.transition(current.id, {
      to: 'Hoàn',
      handling: 'Đối soát xong, khách giữ hàng',
    }, COORDINATOR);
    expect(done.state).toBe('Hoàn');
    expect(done.history.at(-1)).toMatchObject({
      to: 'Hoàn',
      handling: 'Đối soát xong, khách giữ hàng',
    });
    const lastAudit = (await audit.getAll()).at(-1);
    expect(lastAudit?.detail).toContain('Hướng xử lý: Đối soát xong');
  });

  it('đóng đơn bằng trả hàng đã duyệt thì ghi hướng xử lý từ trả hàng', async () => {
    const { orders, evidence, returns, audit } = await buildServices();
    const orderId = await driveToDelivered({ orders, evidence }, 'key-1');
    seedReturn(returns, 'TH-1001', orderId, 'Đã duyệt');
    const done = await orders.transition(
      orderId,
      { to: 'Hoàn', returnId: 'TH-1001' },
      COORDINATOR,
    );
    expect(done.state).toBe('Hoàn');
    expect(done.history.at(-1)).toMatchObject({
      to: 'Hoàn',
      handling: 'Trả hàng TH-1001 (Đã duyệt): Khách trả vì vỡ 1 chai',
    });
    const lastAudit = (await audit.getAll()).at(-1);
    expect(lastAudit?.detail).toContain('Hướng xử lý: Trả hàng TH-1001');
  });

  it('đóng đơn bằng trả hàng đã hoàn tiền cũng được', async () => {
    const { orders, evidence, returns } = await buildServices();
    const orderId = await driveToDelivered({ orders, evidence }, 'key-1');
    seedReturn(returns, 'TH-1001', orderId, 'Đã hoàn tiền');
    const done = await orders.transition(
      orderId,
      { to: 'Hoàn', returnId: 'TH-1001' },
      COORDINATOR,
    );
    expect(done.state).toBe('Hoàn');
    expect(done.history.at(-1)).toMatchObject({
      to: 'Hoàn',
      handling: 'Trả hàng TH-1001 (Đã hoàn tiền): Khách trả vì vỡ 1 chai',
    });
  });

  it('đóng đơn bằng returnId không có thì báo 400', async () => {
    const { orders, evidence } = await buildServices();
    const orderId = await driveToDelivered({ orders, evidence }, 'key-1');
    await expect(
      orders.transition(
        orderId,
        { to: 'Hoàn', returnId: 'TH-9999' },
        COORDINATOR,
      ),
    ).rejects.toThrow('Không tìm thấy trả hàng TH-9999');
    expect((await orders.findOne(orderId)).state).toBe('Đã giao');
  });

  it('đóng đơn bằng trả hàng của đơn khác thì báo 400', async () => {
    const { orders, evidence, returns } = await buildServices();
    const orderId = await driveToDelivered({ orders, evidence }, 'key-1');
    seedReturn(returns, 'TH-1001', 'DH-9999', 'Đã duyệt');
    await expect(
      orders.transition(
        orderId,
        { to: 'Hoàn', returnId: 'TH-1001' },
        COORDINATOR,
      ),
    ).rejects.toThrow('không phải đơn');
    expect((await orders.findOne(orderId)).state).toBe('Đã giao');
  });

  it('đóng đơn bằng trả hàng chưa duyệt thì báo 400', async () => {
    const { orders, evidence, returns } = await buildServices();
    const orderId = await driveToDelivered({ orders, evidence }, 'key-1');
    seedReturn(returns, 'TH-1001', orderId, 'Chờ xử lý');
    await expect(
      orders.transition(
        orderId,
        { to: 'Hoàn', returnId: 'TH-1001' },
        COORDINATOR,
      ),
    ).rejects.toThrow('chỉ dùng trả hàng đã duyệt');
    expect((await orders.findOne(orderId)).state).toBe('Đã giao');
  });

  it('đóng đơn bằng trả hàng đã từ chối thì báo 400', async () => {
    const { orders, evidence, returns } = await buildServices();
    const orderId = await driveToDelivered({ orders, evidence }, 'key-1');
    seedReturn(returns, 'TH-1001', orderId, 'Đã từ chối');
    await expect(
      orders.transition(
        orderId,
        { to: 'Hoàn', returnId: 'TH-1001' },
        COORDINATOR,
      ),
    ).rejects.toThrow('chỉ dùng trả hàng đã duyệt');
    expect((await orders.findOne(orderId)).state).toBe('Đã giao');
  });

  it('không có cổng trả hàng mà đóng đơn bằng returnId thì bị chặn', async () => {
    const { orders, evidence, returns } = await buildServices({
      withReturnGate: false,
    });
    const orderId = await driveToDelivered({ orders, evidence }, 'key-1');
    seedReturn(returns, 'TH-1001', orderId, 'Đã duyệt');
    await expect(
      orders.transition(
        orderId,
        { to: 'Hoàn', returnId: 'TH-1001' },
        COORDINATOR,
      ),
    ).rejects.toThrow('mô-đun trả hàng chưa được nối');
    expect((await orders.findOne(orderId)).state).toBe('Đã giao');
  });

  it('gửi returnId cho chuyển không cần hướng xử lý thì báo 400', async () => {
    const { orders, returns } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    seedReturn(returns, 'TH-1001', order.id, 'Đã duyệt');
    await expect(
      orders.transition(
        order.id,
        { to: 'Đã kiểm tra', returnId: 'TH-1001' },
        COORDINATOR,
      ),
    ).rejects.toThrow('chỉ dùng khi đóng đơn');
    expect((await orders.findOne(order.id)).state).toBe('Mới tạo');
  });

  it('sửa khách của đơn mở thì được, ghi audit order.edit', async () => {
    const { orders, audit } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    const updated = await orders.update(order.id, {
      customer: 'Hộ nước mắm B',
    }, COORDINATOR);
    expect(updated.customer).toBe('Hộ nước mắm B');
    expect(updated.state).toBe('Mới tạo');
    expect(updated.history).toHaveLength(2);
    expect(
      (await audit.getAll()).filter((record) => record.action === 'order.edit'),
    ).toHaveLength(1);
  });

  it('sửa mặt hàng trước khi đóng gói được, sau khi giữ hàng thì chặn', async () => {
    const { orders } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    const renamed = await orders.update(order.id, {
      items: [{ sku: 'NM-25', quantity: 1 }],
    }, COORDINATOR);
    expect(renamed.items).toEqual([{ sku: 'NM-25', quantity: 1 }]);
    await orders.transition(order.id, { to: 'Đã kiểm tra' }, COORDINATOR);
    await orders.transition(order.id, { to: 'Chờ kho' }, COORDINATOR);
    await orders.transition(order.id, { to: 'Đang đóng gói' }, WAREHOUSE);
    await expect(
      orders.update(order.id, {
        items: [{ sku: 'NM-40', quantity: 1 }],
      }, COORDINATOR),
    ).rejects.toThrow('đã giữ hàng');
    expect((await orders.findOne(order.id)).items).toEqual([
      { sku: 'NM-25', quantity: 1 },
    ]);
    const addressChanged = await orders.update(order.id, {
      address: {
        province: 'Hải Phòng',
        ward: 'Phường Hồng Bàng',
        street: 'Số 12 Lê Lợi',
      },
    }, COORDINATOR);
    expect(addressChanged.addressTrust).toBe(100);
  });

  it('sửa địa chỉ tính lại mức tin cậy', async () => {
    const { orders } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    const updated = await orders.update(order.id, {
      address: { province: 'Hà Nội' },
    }, COORDINATOR);
    expect(updated.addressTrust).toBe(30);
    expect(updated.addressLevel).toBe('Rủi ro cao');
  });

  // Tọa độ lấy 1 lần lúc tách/xác nhận địa chỉ (update), không geocode
  // lúc tạo đơn hay mở màn: đơn mới tạo chưa có tọa độ.
  it('tạo đơn chưa có tọa độ, sửa địa chỉ đủ phần thì geocode 1 lần và lưu lại', async () => {
    const geocode = {
      geocode: jest.fn(async () => ({ latitude: 21.0278, longitude: 105.8342 })),
    } as unknown as GeocodeService;
    const { orders } = await buildServices({ geocode });
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    expect(order.addressLatitude).toBeNull();
    expect(order.addressLongitude).toBeNull();
    const updated = await orders.update(order.id, {
      address: {
        province: 'Hà Nội',
        ward: 'Phường Hai Bà Trưng',
        street: 'Số 8 phố Hàng Bè',
      },
    }, COORDINATOR);
    expect(geocode.geocode).toHaveBeenCalledTimes(1);
    expect(geocode.geocode).toHaveBeenCalledWith({
      province: 'Hà Nội',
      ward: 'Phường Hai Bà Trưng',
      street: 'Số 8 phố Hàng Bè',
    });
    expect(updated.addressLatitude).toBe(21.0278);
    expect(updated.addressLongitude).toBe(105.8342);
    // Đọc lại từ kho vẫn còn tọa độ (không phải chỉ có trong bản trả về).
    expect((await orders.findOne(order.id)).addressLatitude).toBe(21.0278);
  });

  it('sửa lại cùng địa chỉ thì giữ tọa độ, không geocode lại', async () => {
    const geocode = {
      geocode: jest.fn(async () => ({ latitude: 21.0278, longitude: 105.8342 })),
    } as unknown as GeocodeService;
    const { orders } = await buildServices({ geocode });
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    const sameAddress = {
      province: 'Hà Nội',
      ward: 'Phường Hai Bà Trưng',
      street: 'Số 8 phố Hàng Bè',
    };
    await orders.update(order.id, { address: sameAddress }, COORDINATOR);
    const again = await orders.update(order.id, { address: sameAddress }, COORDINATOR);
    expect(geocode.geocode).toHaveBeenCalledTimes(1);
    expect(again.addressLatitude).toBe(21.0278);
    expect(again.addressLongitude).toBe(105.8342);
  });

  it('đổi địa chỉ thì geocode lại; geocode lỗi thì tọa độ về null, địa chỉ vẫn lưu', async () => {
    const geocode = {
      geocode: jest.fn(async () => ({ latitude: 21.0278, longitude: 105.8342 })),
    } as unknown as GeocodeService;
    const { orders } = await buildServices({ geocode });
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    await orders.update(order.id, {
      address: {
        province: 'Hà Nội',
        ward: 'Phường Hai Bà Trưng',
        street: 'Số 8 phố Hàng Bè',
      },
    }, COORDINATOR);
    // Lần đổi địa chỉ sau geocode lỗi: tọa độ cũ không được giữ lại
    // vì điểm cũ là của địa chỉ khác, chấm sai vị trí.
    (geocode.geocode as jest.Mock).mockRejectedValueOnce(new Error('Nominatim down'));
    const moved = await orders.update(order.id, {
      address: {
        province: 'Hải Phòng',
        ward: 'Phường Hồng Bàng',
        street: 'Số 12 Lê Lợi',
      },
    }, COORDINATOR);
    expect(moved.addressTrust).toBe(100);
    expect(moved.addressLatitude).toBeNull();
    expect(moved.addressLongitude).toBeNull();
  });

  it('địa chỉ thiếu phần thì không geocode, tọa độ null', async () => {
    const geocode = {
      geocode: jest.fn(async () => ({ latitude: 21.0278, longitude: 105.8342 })),
    } as unknown as GeocodeService;
    const { orders } = await buildServices({ geocode });
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    const updated = await orders.update(order.id, {
      address: { province: 'Hà Nội' },
    }, COORDINATOR);
    expect(geocode.geocode).not.toHaveBeenCalled();
    expect(updated.addressLatitude).toBeNull();
    expect(updated.addressLongitude).toBeNull();
  });

  it('không có geocode thì sửa địa chỉ vẫn lưu, tọa độ null', async () => {
    const { orders } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    const updated = await orders.update(order.id, {
      address: {
        province: 'Hà Nội',
        ward: 'Phường Hai Bà Trưng',
        street: 'Số 8 phố Hàng Bè',
      },
    }, COORDINATOR);
    expect(updated.addressTrust).toBe(100);
    expect(updated.addressLatitude).toBeNull();
    expect(updated.addressLongitude).toBeNull();
  });

  it('PATCH đổi phone và deadline, total không đổi', async () => {
    const { orders } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    expect(order.total).toBe(284000);
    const updated = await orders.update(
      order.id,
      { phone: '0901234567', deadline: '2026-11-21T09:30:00.000Z' },
      COORDINATOR,
    );
    expect(updated.phone).toBe('0901234567');
    expect(updated.deadline).toBe('2026-11-21T09:30:00.000Z');
    expect(updated.total).toBe(284000);
  });

  it('PATCH null gỡ phone và deadline', async () => {
    const { orders } = await buildServices();
    const order = await orders.create(
      {
        ...createInput('key-1'),
        phone: '0901234567',
        deadline: '2026-11-20T10:00:00.000Z',
      },
      COORDINATOR,
    );
    const updated = await orders.update(
      order.id,
      { phone: null, deadline: null },
      COORDINATOR,
    );
    expect(updated.phone).toBeNull();
    expect(updated.deadline).toBeNull();
  });

  it('PATCH đổi items tính lại total', async () => {
    const { orders } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    expect(order.total).toBe(284000);
    const updated = await orders.update(
      order.id,
      { items: [{ sku: 'NM-25', quantity: 1 }] },
      COORDINATOR,
    );
    expect(updated.items).toEqual([{ sku: 'NM-25', quantity: 1 }]);
    expect(updated.total).toBe(93000);
  });

  it('PATCH deadline sai thì 400, đơn giữ nguyên', async () => {
    const { orders } = await buildServices();
    const order = await orders.create(
      { ...createInput('key-1'), deadline: '2026-11-20T10:00:00.000Z' },
      COORDINATOR,
    );
    await expect(
      orders.update(order.id, { deadline: 'ngày mai nhé' }, COORDINATOR),
    ).rejects.toThrow('không parse được');
    expect((await orders.findOne(order.id)).deadline).toBe(
      '2026-11-20T10:00:00.000Z',
    );
  });

  it('sửa đơn đã đóng thiếu lý do hoặc phê duyệt thì báo 400', async () => {
    const { orders, approvals } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    await orders.transition(order.id, { to: 'Hủy', reason: 'Khách đổi ý' }, COORDINATOR);
    await expect(
      orders.update(order.id, { customer: 'Hộ khác' }, COORDINATOR),
    ).rejects.toThrow('cần có lý do');
    await expect(
      orders.update(order.id, {
        customer: 'Hộ khác',
        reason: 'Sửa tên khách cho đúng sổ',
      }, COORDINATOR),
    ).rejects.toThrow('cần có phê duyệt');
    const approval = await approvals.request(
      {
        type: 'order.edit.closed',
        subjectId: order.id,
        reason: 'Sửa tên khách cho đúng sổ',
      },
      COORDINATOR,
    );
    await expect(
      orders.update(order.id, {
        customer: 'Hộ khác',
        reason: 'Sửa tên khách cho đúng sổ',
        approvalId: approval.id,
      }, COORDINATOR),
    ).rejects.toThrow('chưa được duyệt');
  });

  it('sửa đơn đã đóng có lý do và phê duyệt đã duyệt thì được, ghi audit riêng', async () => {
    const { orders, audit, approvals } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    await orders.transition(order.id, { to: 'Hủy', reason: 'Khách đổi ý' }, COORDINATOR);
    const approval = await approvals.request(
      {
        type: 'order.edit.closed',
        subjectId: order.id,
        reason: 'Sửa tên khách cho đúng sổ',
      },
      COORDINATOR,
    );
    await approvals.approve(approval.id, MANAGER, 'Đồng ý sửa');
    const updated = await orders.update(order.id, {
      customer: 'Hộ nước mắm B',
      reason: 'Sửa tên khách cho đúng sổ',
      approvalId: approval.id,
    }, COORDINATOR);
    expect(updated.customer).toBe('Hộ nước mắm B');
    expect(updated.history.at(-1)).toMatchObject({
      from: 'Hủy',
      to: 'Hủy',
      reason: 'Sửa tên khách cho đúng sổ',
    });
    const approved = (await audit.getAll()).filter(
      (record) => record.action === 'order.edit.approved',
    );
    expect(approved).toHaveLength(1);
    expect(approved[0].detail).toContain('Phê duyệt: AP-1001 bởi quan-ly');
    expect((await approvals.get(approval.id)).appliedAt).not.toBeNull();
    await expect(
      orders.update(order.id, {
        customer: 'Hộ nước mắm C',
        reason: 'Sửa tiếp',
        approvalId: approval.id,
      }, COORDINATOR),
    ).rejects.toThrow('đã được dùng');
  });

  it('sửa đơn không có trường nào hoặc không tồn tại thì báo lỗi', async () => {
    const { orders } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    await expect(
      orders.update(order.id, {}, COORDINATOR),
    ).rejects.toThrow('ít nhất 1 trường');
    await expect(
      orders.update('DH-9999', { customer: 'X' }, COORDINATOR),
    ).rejects.toThrow('Không tìm thấy đơn');
  });

  it('không tìm thấy đơn thì báo 404', async () => {
    const { orders } = await buildServices();
    await expect(
      orders.transition('DH-9999', { to: 'Đã kiểm tra' }, COORDINATOR),
    ).rejects.toThrow('Không tìm thấy đơn');
    await expect(orders.findOne('DH-9999')).rejects.toThrow(
      'Không tìm thấy đơn',
    );
  });

  it('từ chối dữ liệu tạo đơn không hợp lệ', async () => {
    const { orders } = await buildServices();
    await expect(
      orders.create({ ...createInput('key-1'), customer: '' }, COORDINATOR),
    ).rejects.toThrow('customer là bắt buộc');
    await expect(
      orders.create({ ...createInput('key-1'), items: [] }, COORDINATOR),
    ).rejects.toThrow('items phải là mảng không rỗng');
    await expect(
      orders.create({
        ...createInput('key-1'),
        items: [{ sku: 'NM-40', quantity: 0 }],
      }, COORDINATOR),
    ).rejects.toThrow('số nguyên dương');
  });

  it('tạo đơn kèm kênh Nhắn tin thì lưu channelId, không ghi thêm audit', async () => {
    const { orders, audit } = await buildServices();
    const order = await orders.create(
      { ...createInput('key-1'), channelId: 'K-1001' },
      COORDINATOR,
    );
    expect(order.channelId).toBe('K-1001');
    expect(await audit.getAll()).toHaveLength(2);
    expect((await audit.getAll()).map((record) => record.action)).toEqual([
      'workflow.instance.started',
      'order.created',
    ]);
  });

  it('tạo đơn thiếu kênh thì 400', async () => {
    const { orders } = await buildServices();
    const { channelId: _removed, ...noChannel } = createInput('key-1');
    await expect(
      orders.create(noChannel as never, COORDINATOR),
    ).rejects.toThrow('Tạo đơn cần có kênh nguồn đơn');
    await expect(
      orders.create(
        { ...createInput('key-1'), channelId: '   ' },
        COORDINATOR,
      ),
    ).rejects.toThrow('Tạo đơn cần có kênh nguồn đơn');
    expect(await orders.list()).toHaveLength(0);
  });

  it('tạo đơn kèm kênh không có thì 404', async () => {
    const { orders } = await buildServices();
    await expect(
      orders.create(
        { ...createInput('key-1'), channelId: 'K-9999' },
        COORDINATOR,
      ),
    ).rejects.toThrow('Không tìm thấy kênh K-9999');
    expect(await orders.list()).toHaveLength(0);
  });

  it('tạo đơn kèm kênh tạm dừng thì 409, không ghi audit', async () => {
    const { orders, audit, channels } = await buildServices();
    await channels.pause('K-1002', COORDINATOR);
    await expect(
      orders.create(
        { ...createInput('key-1'), channelId: 'K-1002' },
        COORDINATOR,
      ),
    ).rejects.toThrow('chỉ nhận đơn khi kênh đang hoạt động');
    expect(await orders.list()).toHaveLength(0);
    expect(
      (await audit.getAll()).filter(
        (record) => record.action === 'order.created',
      ),
    ).toHaveLength(0);
  });

  it('tạo đơn kèm kênh khi mô-đun kênh vắng mặt thì 409', async () => {
    const { workflow, audit, inventory, address, instances, approvals } =
      await buildServices();
    const orders = new OrdersService(
      workflow,
      audit,
      inventory,
      address,
      instances,
      approvals,
      undefined,
      undefined,
    );
    await expect(
      orders.create(
        { ...createInput('key-1'), channelId: 'K-1001' },
        COORDINATOR,
      ),
    ).rejects.toThrow('mô-đun kênh chưa được nối');
  });

  it('PATCH đổi kênh ở đơn mở, gỡ kênh bằng null thì 400, kênh sai thì chặn', async () => {
    const { orders, channels } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    expect(order.channelId).toBe('K-1001');
    const withChannel = await orders.update(
      order.id,
      { channelId: 'K-1002' },
      COORDINATOR,
    );
    expect(withChannel.channelId).toBe('K-1002');
    await expect(
      orders.update(order.id, { channelId: null } as never, COORDINATOR),
    ).rejects.toThrow('không được gỡ kênh nguồn đơn');
    await expect(
      orders.update(order.id, { channelId: 'K-9999' }, COORDINATOR),
    ).rejects.toThrow('Không tìm thấy kênh K-9999');
    await channels.pause('K-1002', COORDINATOR);
    await expect(
      orders.update(order.id, { channelId: 'K-1002' }, COORDINATOR),
    ).rejects.toThrow('chỉ nhận đơn khi kênh đang hoạt động');
    expect((await orders.findOne(order.id)).channelId).toBe('K-1002');
  });

  it('list lọc theo channelId', async () => {
    const { orders } = await buildServices();
    await orders.create(
      { ...createInput('key-1'), channelId: 'K-1001' },
      COORDINATOR,
    );
    await orders.create(
      { ...createInput('key-2'), channelId: 'K-1002' },
      COORDINATOR,
    );
    await orders.create(
      { ...createInput('key-3'), channelId: 'K-1004' },
      COORDINATOR,
    );
    expect(await orders.list()).toHaveLength(3);
    expect(
      (await orders.list({ channelId: 'K-1001' })).map(
        (order) => order.id,
      ),
    ).toEqual(['DH-1001']);
    expect(
      (await orders.list({ channelId: 'K-1002' })).map(
        (order) => order.id,
      ),
    ).toEqual(['DH-1002']);
    expect(
      (await orders.list({ channelId: 'K-1004' })).map(
        (order) => order.id,
      ),
    ).toEqual(['DH-1003']);
    expect(await orders.list({ channelId: 'K-9999' })).toHaveLength(0);
  });

  it('tạo đơn kèm khách hàng KH-1001 thì lưu customerId, không ghi thêm audit', async () => {
    const { orders, audit, customers } = await buildServices();
    const customer = await customers.create(
      { name: 'Hộ nước mắm A', phone: '0901234567' },
      COORDINATOR,
    );
    expect(customer.id).toBe('KH-1001');
    const order = await orders.create(
      { ...createInput('key-1'), customerId: 'KH-1001' },
      COORDINATOR,
    );
    expect(order.customerId).toBe('KH-1001');
    expect((await audit.getAll()).map((record) => record.action)).toEqual([
      'customer.created',
      'workflow.instance.started',
      'order.created',
    ]);
  });

  it('tạo đơn không kèm khách hàng thì customerId null', async () => {
    const { orders } = await buildServices();
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    expect(order.customerId).toBeNull();
  });

  it('tạo đơn kèm khách hàng không có thì 404', async () => {
    const { orders } = await buildServices();
    await expect(
      orders.create(
        { ...createInput('key-1'), customerId: 'KH-9999' },
        COORDINATOR,
      ),
    ).rejects.toThrow('Không tìm thấy khách hàng KH-9999');
    expect(await orders.list()).toHaveLength(0);
  });

  it('tạo đơn kèm customerId rỗng thì 400', async () => {
    const { orders } = await buildServices();
    await expect(
      orders.create(
        { ...createInput('key-1'), customerId: '   ' },
        COORDINATOR,
      ),
    ).rejects.toThrow('customerId phải là chuỗi không rỗng');
    expect(await orders.list()).toHaveLength(0);
  });

  it('tạo đơn kèm khách hàng khi mô-đun khách hàng vắng mặt thì 409', async () => {
    const { workflow, audit, inventory, address, instances, approvals, channels } =
      await buildServices();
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
    await expect(
      orders.create(
        { ...createInput('key-1'), customerId: 'KH-1001' },
        COORDINATOR,
      ),
    ).rejects.toThrow('mô-đun khách hàng chưa được nối');
  });

  it('PATCH đổi khách hàng ở đơn mở, gỡ bằng null, khách sai thì chặn', async () => {
    const { orders, customers } = await buildServices();
    await customers.create(
      { name: 'Hộ nước mắm A', phone: '0901234567' },
      COORDINATOR,
    );
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    expect(order.customerId).toBeNull();
    const withCustomer = await orders.update(
      order.id,
      { customerId: 'KH-1001' },
      COORDINATOR,
    );
    expect(withCustomer.customerId).toBe('KH-1001');
    const cleared = await orders.update(
      order.id,
      { customerId: null },
      COORDINATOR,
    );
    expect(cleared.customerId).toBeNull();
    await expect(
      orders.update(order.id, { customerId: 'KH-9999' }, COORDINATOR),
    ).rejects.toThrow('Không tìm thấy khách hàng KH-9999');
    expect((await orders.findOne(order.id)).customerId).toBeNull();
  });

  it('PATCH khách hàng sai ở đơn đã đóng thì chặn trước khi tiêu phê duyệt', async () => {
    const { orders, approvals, customers } = await buildServices();
    await customers.create(
      { name: 'Hộ nước mắm A', phone: '0901234567' },
      COORDINATOR,
    );
    const order = await orders.create(createInput('key-1'), COORDINATOR);
    await orders.transition(order.id, { to: 'Hủy', reason: 'Khách đổi ý' }, COORDINATOR);
    const approval = await approvals.request(
      {
        type: 'order.edit.closed',
        subjectId: order.id,
        reason: 'Gắn khách cho đúng sổ',
      },
      COORDINATOR,
    );
    await approvals.approve(approval.id, MANAGER, 'Đồng ý');
    await expect(
      orders.update(
        order.id,
        {
          customerId: 'KH-9999',
          reason: 'Gắn khách cho đúng sổ',
          approvalId: approval.id,
        },
        COORDINATOR,
      ),
    ).rejects.toThrow('Không tìm thấy khách hàng KH-9999');
    // Phê duyệt chưa bị tiêu vì kiểm tra khách chạy trước.
    expect((await approvals.get(approval.id)).appliedAt).toBeNull();
  });

  it('list lọc theo customerId', async () => {
    const { orders, customers } = await buildServices();
    await customers.create(
      { name: 'Hộ nước mắm A', phone: '0901234567' },
      COORDINATOR,
    );
    await customers.create(
      { name: 'Hộ nước mắm B', phone: '0901234568' },
      COORDINATOR,
    );
    await orders.create(
      { ...createInput('key-1'), customerId: 'KH-1001' },
      COORDINATOR,
    );
    await orders.create(
      { ...createInput('key-2'), customerId: 'KH-1002' },
      COORDINATOR,
    );
    await orders.create(createInput('key-3'), COORDINATOR);
    expect(await orders.list()).toHaveLength(3);
    expect(
      (await orders.list({ customerId: 'KH-1001' })).map(
        (order) => order.id,
      ),
    ).toEqual(['DH-1001']);
    expect(
      (await orders.list({ customerId: 'KH-1002' })).map(
        (order) => order.id,
      ),
    ).toEqual(['DH-1002']);
    expect(await orders.list({ customerId: 'KH-9999' })).toHaveLength(0);
  });
});

describe('OrdersService.routeToCskh', () => {
  async function createSplitErrorOrder(
    services: Awaited<ReturnType<typeof buildServices>>,
    key: string,
  ) {
    const order = await services.orders.create(
      {
        idempotencyKey: key,
        customer: 'Hộ nước mắm A',
        channelId: 'K-1001',
        items: [{ sku: 'NM-40', quantity: 1 }],
        address: { raw: 'Số 12 ngõ không tên, chỗ nào không rõ' },
      },
      COORDINATOR,
    );
    // Ghi lỗi phân tách lên đơn qua đường sửa đơn có sẵn (chỉ ghi/xóa
    // lỗi, giữ nguyên địa chỉ và tin cậy).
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
      COORDINATOR,
    );
    return services.orders.findOne(order.id);
  }

  it('route thành công: cờ set, ghi audit, trạng thái/tin cậy/lỗi không đổi', async () => {
    const services = await buildServices();
    const order = await createSplitErrorOrder(services, 'key-route-1');
    expect(order.addressTrust).toBeNull();
    const routed = await services.orders.routeToCskh(order.id, COORDINATOR);
    expect(typeof routed.routedToCskhAt).toBe('string');
    expect(Number.isNaN(Date.parse(routed.routedToCskhAt as string))).toBe(
      false,
    );
    expect(routed.state).toBe('Mới tạo');
    expect(routed.addressTrust).toBeNull();
    expect(routed.address?.splitError?.code).toBe('province-not-found');
    const records = (await services.audit.getAll()).filter(
      (record) => record.action === 'order.routed-to-cskh',
    );
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      actor: 'son',
      orderId: order.id,
      from: null,
      to: routed.routedToCskhAt,
    });
  });

  it('route lần 2 thì báo 409, cờ giữ nguyên lần đầu', async () => {
    const services = await buildServices();
    const order = await createSplitErrorOrder(services, 'key-route-2');
    const first = await services.orders.routeToCskh(order.id, COORDINATOR);
    await expect(
      services.orders.routeToCskh(order.id, COORDINATOR),
    ).rejects.toThrow('đã chuyển sang hàng chờ CSKH');
    expect((await services.orders.findOne(order.id)).routedToCskhAt).toBe(
      first.routedToCskhAt,
    );
  });

  it('route đơn không có lỗi phân tách thì báo 409', async () => {
    const services = await buildServices();
    const order = await services.orders.create(createInput('key-route-3'), COORDINATOR);
    await expect(
      services.orders.routeToCskh(order.id, COORDINATOR),
    ).rejects.toThrow('không có lỗi phân tách');
    expect(
      (await services.orders.findOne(order.id)).routedToCskhAt,
    ).toBeNull();
  });

  it('route đơn đã kết thúc thì báo 409', async () => {
    const services = await buildServices();
    const order = await createSplitErrorOrder(services, 'key-route-4');
    await services.orders.transition(
      order.id,
      { to: 'Hủy', reason: 'Khách hủy' },
      COORDINATOR,
    );
    await expect(
      services.orders.routeToCskh(order.id, COORDINATOR),
    ).rejects.toThrow('đã kết thúc ở trạng thái "Hủy"');
  });

  it('vai không phải Điều phối viên trở lên thì bị chặn', async () => {
    const services = await buildServices();
    const order = await createSplitErrorOrder(services, 'key-route-5');
    await expect(
      services.orders.routeToCskh(order.id, CSKH),
    ).rejects.toThrow('cần vai Điều phối viên trở lên');
    await expect(
      services.orders.routeToCskh(order.id, WAREHOUSE),
    ).rejects.toThrow('cần vai Điều phối viên trở lên');
    expect(
      (await services.orders.findOne(order.id)).routedToCskhAt,
    ).toBeNull();
    // Quản lý (Điều phối viên trở lên) chuyển được.
    const routed = await services.orders.routeToCskh(order.id, MANAGER);
    expect(routed.routedToCskhAt).not.toBeNull();
  });

  it('route đơn không có thì báo 404', async () => {
    const services = await buildServices();
    await expect(
      services.orders.routeToCskh('DH-9999', COORDINATOR),
    ).rejects.toThrow('Không tìm thấy đơn DH-9999');
  });

  it('route có lý do hạn chế: đơn đã kết thúc thì báo 409 kể cả khi có lý do', async () => {
    const services = await buildServices();
    const order = await services.orders.create(createInput('key-route-6'), COORDINATOR);
    await services.orders.transition(
      order.id,
      { to: 'Hủy', reason: 'Khách hủy' },
      COORDINATOR,
    );
    await expect(
      services.orders.routeToCskh(order.id, MANAGER, {
        reason: 'khách vào danh sách hạn chế (cờ HG-1001), cần telesale liên hệ giải quyết',
      }),
    ).rejects.toThrow('đã kết thúc ở trạng thái "Hủy"');
    expect(
      (await services.orders.findOne(order.id)).routedToCskhAt,
    ).toBeNull();
  });

  it('route có lý do hạn chế: đơn chưa kết thúc, không có lỗi tách vẫn chuyển được, audit ghi lý do', async () => {
    const services = await buildServices();
    const order = await services.orders.create(createInput('key-route-7'), COORDINATOR);
    const routed = await services.orders.routeToCskh(order.id, MANAGER, {
      reason: 'khách vào danh sách hạn chế (cờ HG-1001), cần telesale liên hệ giải quyết',
    });
    expect(routed.routedToCskhAt).not.toBeNull();
    expect(routed.state).toBe('Mới tạo');
    const records = (await services.audit.getAll()).filter(
      (record) => record.action === 'order.routed-to-cskh',
    );
    expect(records).toHaveLength(1);
    expect(records[0]?.detail).toContain('khách vào danh sách hạn chế');
  });
});

describe('OrdersService.clearCskhRoute', () => {
  it('xóa cờ đã chuyển: cờ về null, ghi audit unrouted', async () => {
    const services = await buildServices();
    const order = await services.orders.create(createInput('key-clear-1'), COORDINATOR);
    await services.orders.routeToCskh(order.id, MANAGER, {
      reason: 'khách vào danh sách hạn chế (cờ HG-1001), cần telesale liên hệ giải quyết',
    });
    expect(
      (await services.orders.findOne(order.id)).routedToCskhAt,
    ).not.toBeNull();
    const cleared = await services.orders.clearCskhRoute(order.id, COORDINATOR);
    expect(cleared.routedToCskhAt).toBeNull();
    const records = (await services.audit.getAll()).filter(
      (record) => record.action === 'order.unrouted-from-cskh',
    );
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ actor: 'son', orderId: order.id });
  });

  it('đơn chưa chuyển thì không làm gì, không ghi audit', async () => {
    const services = await buildServices();
    const order = await services.orders.create(createInput('key-clear-2'), COORDINATOR);
    const cleared = await services.orders.clearCskhRoute(order.id, COORDINATOR);
    expect(cleared.routedToCskhAt).toBeNull();
    const records = (await services.audit.getAll()).filter(
      (record) => record.action === 'order.unrouted-from-cskh',
    );
    expect(records).toHaveLength(0);
  });

  it('đơn không có thì báo 404', async () => {
    const services = await buildServices();
    await expect(
      services.orders.clearCskhRoute('DH-9999', COORDINATOR),
    ).rejects.toThrow('Không tìm thấy đơn DH-9999');
  });
});

describe('OrdersService.cancelWithApproval', () => {
  async function approvedCancelRequest(
    services: Awaited<ReturnType<typeof buildServices>>,
    orderId: string,
  ) {
    const approval = await services.approvals.request(
      {
        type: 'order.cancel-request',
        subjectId: orderId,
        reason: 'Khách hủy (Cuộc gọi CG-1001)',
      },
      CSKH,
    );
    await services.approvals.approve(approval.id, MANAGER);
    return approval;
  }

  it('thực thi yêu cầu đã duyệt: đơn sang Hủy kèm lý do yêu cầu, phê duyệt dùng 1 lần', async () => {
    const services = await buildServices();
    const order = await services.orders.create(
      createInput('key-cancel-1'),
      COORDINATOR,
    );
    const approval = await approvedCancelRequest(services, order.id);
    const cancelled = await services.orders.cancelWithApproval(
      order.id,
      approval.id,
      COORDINATOR,
    );
    expect(cancelled.state).toBe('Hủy');
    expect(cancelled.history.at(-1)).toMatchObject({
      from: 'Mới tạo',
      to: 'Hủy',
      reason: 'Khách hủy (Cuộc gọi CG-1001)',
    });
    expect(
      (await services.approvals.get(approval.id)).appliedAt,
    ).not.toBeNull();
  });

  it('thực thi lần 2 thì báo 409 vì phê duyệt đã dùng', async () => {
    const services = await buildServices();
    const order = await services.orders.create(
      createInput('key-cancel-2'),
      COORDINATOR,
    );
    const approval = await approvedCancelRequest(services, order.id);
    await services.orders.cancelWithApproval(
      order.id,
      approval.id,
      COORDINATOR,
    );
    await expect(
      services.orders.cancelWithApproval(order.id, approval.id, COORDINATOR),
    ).rejects.toThrow('đã được dùng');
  });

  it('thực thi khi yêu cầu chưa duyệt thì báo 409, đơn giữ nguyên', async () => {
    const services = await buildServices();
    const order = await services.orders.create(
      createInput('key-cancel-3'),
      COORDINATOR,
    );
    const approval = await services.approvals.request(
      {
        type: 'order.cancel-request',
        subjectId: order.id,
        reason: 'Khách hủy (Cuộc gọi CG-1001)',
      },
      CSKH,
    );
    await expect(
      services.orders.cancelWithApproval(order.id, approval.id, COORDINATOR),
    ).rejects.toThrow('chưa duyệt nên chưa hủy được');
    expect((await services.orders.findOne(order.id)).state).toBe('Mới tạo');
  });

  it('thực thi với phê duyệt sai loại thì báo 400', async () => {
    const services = await buildServices();
    const order = await services.orders.create(
      createInput('key-cancel-4'),
      COORDINATOR,
    );
    const approval = await services.approvals.request(
      {
        type: 'order.edit.closed',
        subjectId: order.id,
        reason: 'Sửa đơn đã đóng',
      },
      COORDINATOR,
    );
    await services.approvals.approve(approval.id, MANAGER);
    await expect(
      services.orders.cancelWithApproval(order.id, approval.id, COORDINATOR),
    ).rejects.toThrow('không phải yêu cầu hủy đơn');
  });

  it('thực thi với phê duyệt của đơn khác thì báo 400', async () => {
    const services = await buildServices();
    const order = await services.orders.create(
      createInput('key-cancel-5'),
      COORDINATOR,
    );
    const other = await services.orders.create(
      createInput('key-cancel-6'),
      COORDINATOR,
    );
    const approval = await approvedCancelRequest(services, other.id);
    await expect(
      services.orders.cancelWithApproval(order.id, approval.id, COORDINATOR),
    ).rejects.toThrow(
      `không phải yêu cầu hủy đơn ${order.id}`,
    );
  });

  it('thực thi với mã phê duyệt không có thì báo 404', async () => {
    const services = await buildServices();
    const order = await services.orders.create(
      createInput('key-cancel-7'),
      COORDINATOR,
    );
    await expect(
      services.orders.cancelWithApproval(order.id, 'AP-9999', COORDINATOR),
    ).rejects.toThrow('Không tìm thấy phê duyệt AP-9999');
  });

  it('thực thi thiếu mã phê duyệt thì báo 400', async () => {
    const services = await buildServices();
    const order = await services.orders.create(
      createInput('key-cancel-8'),
      COORDINATOR,
    );
    await expect(
      services.orders.cancelWithApproval(order.id, '', COORDINATOR),
    ).rejects.toThrow('cần có mã phê duyệt');
  });

  it('người không có vai Điều phối viên thực thi thì bị chặn', async () => {
    const services = await buildServices();
    const order = await services.orders.create(
      createInput('key-cancel-9'),
      COORDINATOR,
    );
    const approval = await approvedCancelRequest(services, order.id);
    await expect(
      services.orders.cancelWithApproval(order.id, approval.id, CSKH),
    ).rejects.toThrow('cần vai Điều phối viên');
    await expect(
      services.orders.cancelWithApproval(order.id, approval.id, MANAGER),
    ).rejects.toThrow('cần vai Điều phối viên');
    expect((await services.orders.findOne(order.id)).state).toBe('Mới tạo');
    expect(
      (await services.approvals.get(approval.id)).appliedAt,
    ).toBeNull();
  });
});

describe('OrdersService.applyTicketDecision', () => {
  // Đưa đơn tới Chờ kho: trạng thái mà transition() thường từ chối hủy.
  async function driveToWarehouse(
    services: Awaited<ReturnType<typeof buildServices>>,
    key: string,
  ): Promise<string> {
    const order = await services.orders.create(createInput(key), COORDINATOR);
    await services.orders.transition(
      order.id,
      { to: 'Đã kiểm tra' },
      COORDINATOR,
    );
    await services.orders.transition(order.id, { to: 'Chờ kho' }, COORDINATOR);
    return order.id;
  }

  it('hủy đơn ở Chờ kho theo ticket: đơn sang Hủy, instance completed, history ghi ticket', async () => {
    const services = await buildServices();
    const orderId = await driveToWarehouse(services, 'key-ticket-1');
    // Đối chứng: chuyển Hủy thường từ Chờ kho bị workflow từ chối.
    await expect(
      services.orders.transition(
        orderId,
        { to: 'Hủy', reason: 'Khách hủy' },
        COORDINATOR,
      ),
    ).rejects.toThrow();
    expect((await services.orders.findOne(orderId)).state).toBe('Chờ kho');
    const cancelled = await services.orders.applyTicketDecision(
      orderId,
      'Hủy',
      MANAGER,
      {
        ticketId: 'YC-032',
        reason: 'Khách gọi hủy đơn, lý do đổi ý không mua nữa',
      },
    );
    expect(cancelled.state).toBe('Hủy');
    expect(cancelled.history.at(-1)).toMatchObject({
      from: 'Chờ kho',
      to: 'Hủy',
      by: 'quan-ly',
      sourceRef: 'YC-032',
      reason: 'Khách gọi hủy đơn, lý do đổi ý không mua nữa',
    });
    const instance = await services.instances.findByBusinessKey(
      'order-flow',
      orderId,
    );
    expect(instance?.currentState).toBe('Hủy');
    expect(instance?.status).toBe('completed');
  });

  it('hoàn đơn đã giao theo ticket: đơn sang Hoàn kèm hướng xử lý', async () => {
    const services = await buildServices();
    const orderId = await driveToDelivered(services, 'key-ticket-2');
    const returned = await services.orders.applyTicketDecision(
      orderId,
      'Hoàn',
      MANAGER,
      {
        ticketId: 'YC-033',
        reason: 'Khách trả 3 chai NM-CA, lý do đổi sang loại khác',
        handling: 'Khách trả 3 chai NM-CA, lý do đổi sang loại khác',
      },
    );
    expect(returned.state).toBe('Hoàn');
    expect(returned.history.at(-1)).toMatchObject({
      from: 'Đã giao',
      to: 'Hoàn',
      sourceRef: 'YC-033',
      handling: 'Khách trả 3 chai NM-CA, lý do đổi sang loại khác',
    });
  });

  it('hoàn đơn chưa giao theo ticket thì báo 409, đơn giữ nguyên', async () => {
    const services = await buildServices();
    const orderId = await driveToWarehouse(services, 'key-ticket-3');
    await expect(
      services.orders.applyTicketDecision(orderId, 'Hoàn', MANAGER, {
        ticketId: 'YC-033',
        reason: 'Khách trả hàng',
      }),
    ).rejects.toThrow('chỉ áp được cho đơn đang ở trạng thái "Đã giao"');
    expect((await services.orders.findOne(orderId)).state).toBe('Chờ kho');
  });

  it('hủy đơn đã đóng theo ticket thì báo 409', async () => {
    const services = await buildServices();
    const orderId = await driveToWarehouse(services, 'key-ticket-4');
    await services.orders.applyTicketDecision(orderId, 'Hủy', MANAGER, {
      ticketId: 'YC-032',
      reason: 'Khách hủy',
    });
    await expect(
      services.orders.applyTicketDecision(orderId, 'Hủy', MANAGER, {
        ticketId: 'YC-034',
        reason: 'Khách hủy lần nữa',
      }),
    ).rejects.toThrow('đã ở trạng thái đóng "Hủy"');
  });

  // Đưa đơn tới Đang đóng gói: hàng đã trừ khỏi kệ lúc đóng gói.
  async function driveToPacking(
    services: Awaited<ReturnType<typeof buildServices>>,
    key: string,
  ): Promise<string> {
    const orderId = await driveToWarehouse(services, key);
    await services.orders.transition(
      orderId,
      { to: 'Đang đóng gói' },
      WAREHOUSE,
    );
    return orderId;
  }

  it('hủy đơn chưa đóng gói qua ticket thì chỉ trả phần giữ, stock không đổi', async () => {
    const services = await buildServices();
    const orderId = await driveToWarehouse(services, 'key-ticket-stock-1');
    expect(await services.inventory.get('NM-40')).toMatchObject({
      stock: 452,
      reserved: 2,
    });
    const cancelled = await services.orders.applyTicketDecision(
      orderId,
      'Hủy',
      MANAGER,
      { ticketId: 'YC-032', reason: 'Khách hủy' },
    );
    expect(cancelled.state).toBe('Hủy');
    expect(await services.inventory.get('NM-40')).toMatchObject({
      stock: 452,
      reserved: 0,
    });
  });

  it('hủy đơn đã đóng gói qua ticket thì cộng lại stock', async () => {
    const services = await buildServices();
    const orderId = await driveToPacking(services, 'key-ticket-stock-2');
    expect(await services.inventory.get('NM-40')).toMatchObject({
      stock: 450,
      reserved: 0,
    });
    const cancelled = await services.orders.applyTicketDecision(
      orderId,
      'Hủy',
      MANAGER,
      { ticketId: 'YC-032', reason: 'Khách hủy' },
    );
    expect(cancelled.state).toBe('Hủy');
    expect(await services.inventory.get('NM-40')).toMatchObject({
      stock: 452,
      reserved: 0,
    });
  });

  it('hoàn đơn đã giao qua ticket thì cộng lại stock', async () => {
    const services = await buildServices();
    const orderId = await driveToDelivered(services, 'key-ticket-stock-3');
    expect(await services.inventory.get('NM-40')).toMatchObject({
      stock: 450,
      reserved: 0,
    });
    const returned = await services.orders.applyTicketDecision(
      orderId,
      'Hoàn',
      MANAGER,
      { ticketId: 'YC-033', reason: 'Khách trả hàng' },
    );
    expect(returned.state).toBe('Hoàn');
    expect(await services.inventory.get('NM-40')).toMatchObject({
      stock: 452,
      reserved: 0,
    });
  });

  it('hủy đơn đã giao qua ticket không cộng lại stock', async () => {
    const services = await buildServices();
    const orderId = await driveToDelivered(services, 'key-ticket-stock-4');
    expect(await services.inventory.get('NM-40')).toMatchObject({
      stock: 450,
      reserved: 0,
    });
    const cancelled = await services.orders.applyTicketDecision(
      orderId,
      'Hủy',
      MANAGER,
      { ticketId: 'YC-032', reason: 'Khách hủy' },
    );
    expect(cancelled.state).toBe('Hủy');
    expect(await services.inventory.get('NM-40')).toMatchObject({
      stock: 450,
      reserved: 0,
    });
  });
});

describe('PostgresOrderStore', () => {
  // Dựng toàn bộ service trên 1 DB ảo. Truyền db đã có để mô phỏng khởi
  // động lại API: service mới, cùng dữ liệu Postgres.
  async function buildPostgresStack(
    sharedDb?: DbService,
    options?: { outbox?: OutboxService },
  ) {
    const db = sharedDb ?? (await createTestDbService());
    const workflow = new WorkflowService();
    workflow.onModuleInit();
    const audit = new AuditService(new PostgresAuditStore(db));
    const inventory = new InventoryService(new PostgresInventoryStore(db));
    await inventory.onModuleInit();
    const address = new AddressService();
    address.onModuleInit();
    const idSequence = new IdSequenceService(
      new PostgresIdSequenceStore(db),
    );
    const instances = new WorkflowInstanceService(
      workflow,
      audit,
      new PostgresWorkflowInstanceStore(db),
      idSequence,
    );
    await instances.onModuleInit();
    const approvals = new ApprovalService(
      audit,
      new PostgresApprovalStore(db),
    );
    await approvals.onModuleInit();
    const channels = new ChannelsService(
      audit,
      new PostgresChannelStore(db),
    );
    await channels.onModuleInit();
    const customers = new CustomersService(
      audit,
      new PostgresCustomerStore(db),
    );
    await customers.onModuleInit();
    const store = new PostgresOrderStore(db);
    const outbox =
      options?.outbox ?? new OutboxService(new PostgresOutboxStore(db));
    const orders = new OrdersService(
      workflow,
      audit,
      inventory,
      address,
      instances,
      approvals,
      store,
      undefined,
      channels,
      customers,
      undefined,
      undefined,
      db,
      outbox,
      idSequence,
    );
    await orders.onModuleInit();
    return {
      db,
      orders,
      audit,
      inventory,
      instances,
      approvals,
      store,
      channels,
      customers,
      outbox,
      idSequence,
    };
  }

  it('tạo đơn rồi đọc lại giống hệt, kèm lịch sử và instance', async () => {
    const { orders, audit, instances, store } = await buildPostgresStack();
    const created = await orders.create(createInput('key-1'), COORDINATOR);
    expect(created.id).toBe('DH-1009');
    expect(created.workflowInstanceId).toBe('WF-1009');
    const loaded = await store.findById('DH-1009');
    expect(loaded).toEqual(created);
    expect(loaded?.address).toEqual({
      province: 'Hà Nội',
      ward: 'Phường Hai Bà Trưng',
      street: 'Số 8 phố Hàng Bè',
    });
    expect(loaded?.addressTrust).toBe(100);
    const instance = await instances.findByBusinessKey('order-flow', 'DH-1009');
    expect(instance?.id).toBe('WF-1009');
    expect(await store.findByIdempotencyKey('key-1')).toEqual(created);
    expect(await store.findByIdempotencyKey('khong-co')).toBeNull();
    expect((await store.list()).map((order) => order.id)).toEqual([
      'DH-1001',
      'DH-1002',
      'DH-1003',
      'DH-1004',
      'DH-1005',
      'DH-1006',
      'DH-1007',
      'DH-1008',
      'DH-1009',
    ]);
    expect((await audit.verify()).valid).toBe(true);
  });

  it('khởi động lại service thì số đơn tiếp tục tăng, đơn cũ còn nguyên', async () => {
    const first = await buildPostgresStack();
    const one = await first.orders.create(createInput('key-1'), COORDINATOR);
    expect(one.id).toBe('DH-1009');
    await first.orders.transition(one.id, { to: 'Đã kiểm tra' }, COORDINATOR);
    // Mô phỏng khởi động lại: service mới, cùng kho Postgres.
    const second = await buildPostgresStack(first.db);
    const two = await second.orders.create(createInput('key-2'), COORDINATOR);
    expect(two.id).toBe('DH-1010');
    const old = await second.orders.findOne('DH-1009');
    expect(old.state).toBe('Đã kiểm tra');
    expect(old.history).toHaveLength(2);
    expect((await second.audit.verify()).valid).toBe(true);
  });

  it('tạo đơn kèm kênh rồi đọc lại, channelId lưu bền qua khởi động lại', async () => {
    const first = await buildPostgresStack();
    const one = await first.orders.create(
      { ...createInput('key-1'), channelId: 'K-1001' },
      COORDINATOR,
    );
    expect(one.id).toBe('DH-1009');
    expect(one.channelId).toBe('K-1001');
    const loaded = await first.store.findById('DH-1009');
    expect(loaded).toEqual(one);
    // Mô phỏng khởi động lại: service mới, cùng kho Postgres.
    const second = await buildPostgresStack(first.db);
    const reopened = await second.orders.findOne('DH-1009');
    expect(reopened.channelId).toBe('K-1001');
    // Kênh mẫu vẫn còn sau khi khởi động lại, không nạp seed lại.
    expect(
      (await second.channels.list()).map((channel) => channel.id),
    ).toEqual(['K-1001', 'K-1002', 'K-1004']);
    // Kênh tạo tay tiếp theo nối số thứ tự K-1005.
    const next = await second.channels.create(
      { name: 'Sàn thương mại' },
      COORDINATOR,
    );
    expect(next.id).toBe('K-1005');
  });

  it('tạo đơn kèm khách hàng rồi đọc lại, customerId lưu bền qua khởi động lại', async () => {
    const first = await buildPostgresStack();
    const customer = await first.customers.create(
      { name: 'Hộ nước mắm A', phone: '0901234567' },
      COORDINATOR,
    );
    expect(customer.id).toBe('KH-1001');
    const one = await first.orders.create(
      { ...createInput('key-1'), customerId: 'KH-1001' },
      COORDINATOR,
    );
    expect(one.id).toBe('DH-1009');
    expect(one.customerId).toBe('KH-1001');
    const loaded = await first.store.findById('DH-1009');
    expect(loaded).toEqual(one);
    // Mô phỏng khởi động lại: service mới, cùng kho Postgres.
    const second = await buildPostgresStack(first.db);
    const reopened = await second.orders.findOne('DH-1009');
    expect(reopened.customerId).toBe('KH-1001');
    // Khách hàng vẫn còn sau khi khởi động lại; khách tiếp theo nối số
    // thứ tự KH-1002.
    expect(await second.customers.get('KH-1001')).toMatchObject({
      name: 'Hộ nước mắm A',
      phone: '0901234567',
    });
    const next = await second.customers.create(
      { name: 'Hộ nước mắm B', phone: '0901234568' },
      COORDINATOR,
    );
    expect(next.id).toBe('KH-1002');
  });

  it('tạo đơn có phone/deadline/total rồi đọc lại, lưu bền qua khởi động lại', async () => {
    const first = await buildPostgresStack();
    const one = await first.orders.create(
      {
        ...createInput('key-1'),
        phone: '0901234567',
        deadline: '2026-11-20T10:00:00.000Z',
        items: [{ sku: 'NM-25', quantity: 2 }],
      },
      COORDINATOR,
    );
    expect(one.id).toBe('DH-1009');
    expect(one.phone).toBe('0901234567');
    expect(one.deadline).toBe('2026-11-20T10:00:00.000Z');
    expect(one.total).toBe(186000);
    const loaded = await first.store.findById('DH-1009');
    expect(loaded).toEqual(one);
    // Mô phỏng khởi động lại: service mới, cùng kho Postgres.
    const second = await buildPostgresStack(first.db);
    const reopened = await second.orders.findOne('DH-1009');
    expect(reopened.phone).toBe('0901234567');
    expect(reopened.deadline).toBe('2026-11-20T10:00:00.000Z');
    expect(reopened.total).toBe(186000);
  });

  it('cấp DH/WF qua DB counter và tiếp tục đúng sau restart', async () => {
    const first = await buildPostgresStack();
    const one = await first.orders.create(
      createInput('key-dbseq-1'),
      COORDINATOR,
    );
    expect(one.id).toBe('DH-1009');
    expect(one.workflowInstanceId).toBe('WF-1009');

    // Mô phỏng restart: service mới, cùng DB; counter phải tiếp tục.
    const second = await buildPostgresStack(first.db);
    const two = await second.orders.create(
      createInput('key-dbseq-2'),
      COORDINATOR,
    );
    expect(two.id).toBe('DH-1010');
    expect(two.workflowInstanceId).toBe('WF-1010');

    const counters = await first.db.query(
      'SELECT name, value FROM id_counters ORDER BY name',
    );
    const values = new Map(
      (counters.rows as Array<{ name: string; value: number | string }>).map(
        (row) => [row.name, Number(row.value)],
      ),
    );
    expect(values.get('order:DH')).toBe(1011);
    expect(values.get('workflow:WF')).toBe(1011);
  });

  it('cấp LS qua counter riêng, không lẫn dãy DH', async () => {
    const { orders, db } = await buildPostgresStack();
    const order = await orders.create(
      createInput('key-ls-1'),
      COORDINATOR,
      { idPrefix: 'LS' },
    );
    expect(order.id).toBe('LS-1001');
    expect(order.workflowInstanceId).toBe('WF-1009');

    const counters = await db.query(
      "SELECT name, value FROM id_counters WHERE name LIKE 'order:%' ORDER BY name",
    );
    const values = new Map(
      (counters.rows as Array<{ name: string; value: number | string }>).map(
        (row) => [row.name, Number(row.value)],
      ),
    );
    expect(values.get('order:LS')).toBe(1002);
    expect(values.get('order:DH')).toBe(1009);
  });

  it('ghi outbox cùng transaction và relay idempotent', async () => {
    const { orders, outbox } = await buildPostgresStack();
    const order = await orders.create(
      createInput('key-outbox-1'),
      COORDINATOR,
    );
    await orders.transition(order.id, { to: 'Đã kiểm tra' }, COORDINATOR);
    await orders.transition(order.id, { to: 'Chờ kho' }, COORDINATOR);
    await orders.transition(
      order.id,
      { to: 'Đang đóng gói' },
      WAREHOUSE,
    );

    const events = (await outbox.list({})).filter(
      (event) => event.aggregateId === order.id,
    );
    expect(events.map((event) => event.type)).toEqual([
      'order.created',
      'order.transitioned',
      'order.transitioned',
      'order.transitioned',
      'inventory.reserved',
    ]);
    expect(
      events.find((event) => event.type === 'inventory.reserved')?.payload,
    ).toMatchObject({
      orderId: order.id,
      items: [{ sku: 'NM-40', quantity: 2 }],
    });

    const pending = await outbox.list({ status: 'pending' });
    const relayed = await outbox.relay();
    expect(relayed.processed).toBe(pending.length);
    expect(await outbox.list({ status: 'pending' })).toHaveLength(0);
    expect((await outbox.relay()).processed).toBe(0);
  });

  it('outbox lỗi khi transition thì lỗi lan ra ngoài và không phát event', async () => {
    const toggle = new ToggleOutboxStore();
    const outbox = new OutboxService(toggle);
    const { orders } = await buildPostgresStack(undefined, { outbox });
    const order = await orders.create(
      createInput('key-rollback-transition'),
      COORDINATOR,
    );

    toggle.fail = true;
    await expect(
      orders.transition(order.id, { to: 'Đã kiểm tra' }, COORDINATOR),
    ).rejects.toThrow('outbox down');

    // pg-mem không mô phỏng ROLLBACK đầy đủ; phần rollback order/instance/
    // audit/tồn kho được kiểm tra trên Postgres thật ở runtime. Ở đây phải
    // chắc chắn không có event mới và lỗi không bị nuốt.
    expect(
      (await outbox.list({})).filter(
        (event) =>
          event.type === 'order.transitioned' &&
          event.aggregateId === order.id,
      ),
    ).toHaveLength(0);
  });

  it('outbox lỗi khi tạo đơn thì không phát order.created', async () => {
    const toggle = new ToggleOutboxStore();
    const outbox = new OutboxService(toggle);
    const { orders } = await buildPostgresStack(undefined, { outbox });

    toggle.fail = true;
    await expect(
      orders.create(createInput('key-rollback-create'), COORDINATOR),
    ).rejects.toThrow('outbox down');

    expect(
      (await outbox.list({})).filter(
        (event) =>
          event.type === 'order.created' &&
          event.aggregateId === 'DH-1009',
      ),
    ).toHaveLength(0);
  });

  it('denial vẫn ghi audit sau khi transaction rollback', async () => {
    const { orders, audit, store } = await buildPostgresStack();
    const order = await orders.create(
      createInput('key-denial-tx'),
      COORDINATOR,
    );
    await expect(
      orders.transition(order.id, { to: 'Đã kiểm tra' }, WAREHOUSE),
    ).rejects.toThrow('yêu cầu vai');

    expect((await store.findById(order.id))?.state).toBe('Mới tạo');
    expect(
      (await audit.getAll()).filter(
        (record) => record.action === 'order.transition.denied',
      ),
    ).toHaveLength(1);
  });
});

describe('OrdersService seed mẫu', () => {
  const originalSeedPath = process.env.ORDERS_SEED_PATH;
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'orders-test-'));
  });

  afterEach(() => {
    if (originalSeedPath === undefined) {
      delete process.env.ORDERS_SEED_PATH;
    } else {
      process.env.ORDERS_SEED_PATH = originalSeedPath;
    }
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('nạp seed trong repo: 8 đơn DH-1001..DH-1008 đúng trạng thái đích', async () => {
    const { orders, audit, inventory } = await buildServices();
    await orders.onModuleInit();
    const list = await orders.list();
    expect(list.map((order) => order.id)).toEqual([
      'DH-1001',
      'DH-1002',
      'DH-1003',
      'DH-1004',
      'DH-1005',
      'DH-1006',
      'DH-1007',
      'DH-1008',
    ]);
    expect(list.map((order) => order.state)).toEqual([
      'Mới tạo',
      'Mới tạo',
      'Đã kiểm tra',
      'Đã kiểm tra',
      'Chờ kho',
      'Chờ kho',
      'Đang đóng gói',
      'Chờ điều xe',
    ]);
    // Theo luồng mới, 2 đơn Mới tạo chỉ lưu chuỗi thô khách ghi, chưa
    // tách, chưa chấm điểm (tin cậy null); 6 đơn còn lại đã qua bước
    // tách địa chỉ nên địa chỉ đủ 100.
    const [raw1, raw2, ...rest] = list;
    expect(raw1?.address).toEqual({
      raw: 'Số 12 ngõ 34 phố Hàng Bè, Phường Không Có, Quận Không Có, Hà Nội',
    });
    expect(raw1?.addressTrust).toBeNull();
    expect(raw1?.addressLevel).toBeNull();
    expect(raw2?.address).toEqual({
      raw: 'Số 12 phố Hàng Bè, Phường Hai Bà Trưng, Hà Nội',
    });
    expect(raw2?.addressTrust).toBeNull();
    expect(raw2?.addressLevel).toBeNull();
    expect(rest.every((order) => order.addressTrust === 100)).toBe(true);
    // Tổng tiền do server tính từ giá kho: NM-25 93000, NM-15 64000,
    // HS-KHO 105000.
    expect(list.map((order) => order.total)).toEqual([
      186000, 64000, 210000, 157000, 192000, 105000, 186000, 210000,
    ]);
    // 2 đơn đã qua đóng gói giữ hàng: NM-25 giữ 2, HS-KHO giữ 2. Tồn kho
    // trong tệp seed là tồn kho đầu kỳ nên số tồn cuối sau 8 đơn demo
    // bằng stock trong tệp trừ 2; đủ 112 đơn lịch sử thì còn 486 và 304
    // (kiểm ở historical-seed.service.spec.ts).
    const seedStock = (
      JSON.parse(
        readFileSync(
          join(__dirname, '..', 'inventory', 'data', 'inventory.seed.json'),
          'utf-8',
        ) as string,
      ) as {
        items: { sku: string; stock: number }[];
      }
    ).items;
    const initialStock = (sku: string): number =>
      seedStock.find((item) => item.sku === sku)?.stock ?? 0;
    // Đơn demo giữ hàng từ lúc tạo như đơn thường: đơn đã qua đóng gói
    // (DH-1007 NM-25 2, DH-1008 HS-KHO 2) đã chuyển giữ thành xuất kho
    // nên stock trừ 2 và reserved về 0 phần đó; đơn chưa đóng gói vẫn
    // giữ (NM-25: DH-1001 2 + DH-1004 1 = 3; HS-KHO: DH-1003 2 +
    // DH-1006 1 = 3).
    expect(await inventory.get('NM-25')).toMatchObject({
      stock: initialStock('NM-25') - 2,
      reserved: 3,
    });
    expect(await inventory.get('HS-KHO')).toMatchObject({
      stock: initialStock('HS-KHO') - 2,
      reserved: 3,
    });
    // Audit ghi đúng người thực hiện là hệ thống seed, 8 lần tạo đơn.
    const created = (await audit.getAll()).filter(
      (record) => record.action === 'order.created',
    );
    expect(created).toHaveLength(8);
    expect(created.every((record) => record.actor === 'seed')).toBe(true);
    expect(created.every((record) => record.role === 'Quản trị viên')).toBe(
      true,
    );
    expect((await audit.verify()).valid).toBe(true);
    // Đơn tạo tay tiếp theo nối số DH-1009.
    const next = await orders.create(createInput('key-1'), COORDINATOR);
    expect(next.id).toBe('DH-1009');
  });

  it('lần 2 không nạp lại seed, đơn tạo tay nối số', async () => {
    const { orders } = await buildServices();
    await orders.onModuleInit();
    await orders.onModuleInit();
    expect((await orders.list()).map((order) => order.id)).toEqual([
      'DH-1001',
      'DH-1002',
      'DH-1003',
      'DH-1004',
      'DH-1005',
      'DH-1006',
      'DH-1007',
      'DH-1008',
    ]);
    const next = await orders.create(createInput('key-1'), COORDINATOR);
    expect(next.id).toBe('DH-1009');
  });

  it('tệp seed sai hình dạng thì chặn khởi động', async () => {
    const path = join(tempDir, 'orders.test.json');
    writeFileSync(
      path,
      JSON.stringify({
        items: [
          {
            idempotencyKey: 'seed-order-x',
            customer: 'Hộ nước mắm X',
            items: [{ sku: 'NM-25', quantity: 1 }],
            targetState: 'Đang giao',
          },
        ],
      }),
    );
    process.env.ORDERS_SEED_PATH = path;
    const { orders } = await buildServices();
    await expect(orders.onModuleInit()).rejects.toThrow('targetState');
  });
});

describe('OrdersService chặn tạo đơn cho khách hạn chế cực đoan', () => {
  const PHONE = '0909999999';
  const AT = '2026-11-20T10:00:00.000Z';

  // Ghi đơn/trả hàng giả vào kho của cổng chặn, để cổng tính tỷ lệ như
  // kho thật mà không cần chạy cả luồng giao hàng.
  async function seedHistory(
    services: Awaited<ReturnType<typeof buildServices>>,
    orderCount: number,
    returnCount: number,
    failedCount: number,
  ): Promise<void> {
    for (let i = 1; i <= orderCount; i += 1) {
      const history = [];
      if (i <= failedCount) {
        history.push({
          from: 'Đang giao',
          to: 'Chờ điều xe',
          by: 'nam',
          role: 'Tài xế',
          at: AT,
          reason: 'Khách không nghe máy, hẹn giao lại.',
        });
      }
      await services.orderStore.save({
        id: `DH-seed-${i}`,
        idempotencyKey: `seed-${i}`,
        customer: 'Khách hạn chế',
        phone: PHONE,
        createdAt: AT,
        state: 'Đã giao',
        history,
      } as unknown as Order);
      if (i <= returnCount) {
        await services.returnStore.save({
          id: `TH-seed-${i}`,
          orderId: `DH-seed-${i}`,
          reason: 'Khách đổi ý, hàng còn nguyên',
          status: 'Đã hoàn tiền',
          createdAt: AT,
          updatedAt: AT,
        });
      }
    }
  }

  async function seedRestrictedFlag(
    services: Awaited<ReturnType<typeof buildServices>>,
  ): Promise<void> {
    const flag: RestrictedFlag = {
      id: 'HG-9001',
      orderId: 'DH-seed-1',
      customerId: null,
      customerPhone: PHONE,
      status: 'Hạn chế',
      source: 'CSKH',
      reason: 'Khách hoàn 7/7 đơn.',
      createdBy: 'seed',
      decidedBy: 'seed',
      decidedAt: AT,
      createdAt: AT,
      updatedAt: AT,
    };
    await services.flagStore.save(flag);
  }

  it('chặn khi đủ cả 3: cờ Hạn chế, từ 7 đơn, hoàn 100%, message có số liệu', async () => {
    const services = await buildServices({ withRestrictedGuard: true });
    await seedHistory(services, 7, 7, 0);
    await seedRestrictedFlag(services);
    await expect(
      services.orders.create(
        { ...createInput('key-blocked'), phone: PHONE },
        COORDINATOR,
      ),
    ).rejects.toThrow(
      'Khách đang trong danh sách hạn chế (7 đơn, hoàn 7 lần, tỷ lệ hoàn 100%, không nhận 0 lần, tỷ lệ không nhận 0%) nên không tạo được đơn mới.',
    );
  });

  it('chặn khi đủ cả 3 qua bôm hàng: cờ Hạn chế, 7 đơn, không nhận 7 lần', async () => {
    const services = await buildServices({ withRestrictedGuard: true });
    await seedHistory(services, 7, 0, 7);
    await seedRestrictedFlag(services);
    await expect(
      services.orders.create(
        { ...createInput('key-blocked-nr'), phone: PHONE },
        COORDINATOR,
      ),
    ).rejects.toThrow('tỷ lệ không nhận 100%');
  });

  it('cho tạo khi chưa có cờ dù hoàn 100% trên 7 đơn', async () => {
    const services = await buildServices({ withRestrictedGuard: true });
    await seedHistory(services, 7, 7, 0);
    const order = await services.orders.create(
      { ...createInput('key-nofeed'), phone: PHONE },
      COORDINATOR,
    );
    expect(order.phone).toBe(PHONE);
  });

  it('cho tạo khi có cờ nhưng dưới 7 đơn dù hoàn 100%', async () => {
    const services = await buildServices({ withRestrictedGuard: true });
    await seedHistory(services, 6, 6, 0);
    await seedRestrictedFlag(services);
    const order = await services.orders.create(
      { ...createInput('key-under7'), phone: PHONE },
      COORDINATOR,
    );
    expect(order.phone).toBe(PHONE);
  });

  it('cho tạo khi có cờ, 7 đơn nhưng hoàn 6/7 = 86% dưới 90%', async () => {
    const services = await buildServices({ withRestrictedGuard: true });
    await seedHistory(services, 7, 6, 0);
    await seedRestrictedFlag(services);
    const order = await services.orders.create(
      { ...createInput('key-under90'), phone: PHONE },
      COORDINATOR,
    );
    expect(order.phone).toBe(PHONE);
  });

  it('cho tạo khi đơn không có SĐT dù có cờ hạn chế', async () => {
    const services = await buildServices({ withRestrictedGuard: true });
    await seedHistory(services, 7, 7, 0);
    await seedRestrictedFlag(services);
    const order = await services.orders.create(
      createInput('key-nophone'),
      COORDINATOR,
    );
    expect(order.phone).toBeNull();
  });
});
