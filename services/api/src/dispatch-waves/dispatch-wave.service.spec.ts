// SPDX-License-Identifier: Apache-2.0
import { AddressService } from '../address/address.service';
import { ApprovalService } from '../approvals/approval.service';
import { InMemoryApprovalStore } from '../approvals/approval.store';
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import { ChannelsService } from '../channels/channel.service';
import { InMemoryChannelStore } from '../channels/channel.store';
import { DeliveryEventsService } from '../delivery-events/delivery-event.service';
import { InMemoryDeliveryEventStore } from '../delivery-events/delivery-event.store';
import { DriversService } from '../drivers/driver.service';
import { InMemoryDriverStore } from '../drivers/driver.store';
import { InventoryService } from '../inventory/inventory.service';
import { OrdersService } from '../orders/orders.service';
import type { Order } from '../orders/orders.types';
import { ShipmentsService } from '../shipments/shipment.service';
import { ShipmentGateAdapter } from '../shipments/shipment-gate.adapter';
import { InMemoryShipmentStore } from '../shipments/shipment.store';
import { VehiclesService } from '../vehicles/vehicle.service';
import { InMemoryVehicleStore } from '../vehicles/vehicle.store';
import { WorkflowInstanceService } from '../workflow/instance.service';
import { InMemoryWorkflowInstanceStore } from '../workflow/instance.store';
import { WorkflowService } from '../workflow/workflow.service';
import { DispatchWaveService } from './dispatch-wave.service';
import {
  InMemoryDispatchWaveRequestStore,
  InMemoryDispatchWaveStore,
} from './dispatch-wave.store';
import type { DispatchWaveRequestStore } from './dispatch-wave.types';

const DISPATCHER: Caller = {
  userId: 'user-son',
  username: 'son',
  roles: ['Điều phối viên'],
};
const MANAGER: Caller = {
  userId: 'user-quanly',
  username: 'quan-ly',
  roles: ['Quản lý'],
};
const WAREHOUSE: Caller = {
  userId: 'user-minh',
  username: 'minh',
  roles: ['Nhân viên kho'],
};
const DRIVER_NAM: Caller = {
  userId: 'user-nam',
  username: 'nam',
  roles: ['Tài xế'],
};
const DRIVER_DEMO: Caller = {
  userId: 'user-demo-driver',
  username: 'demo.driver',
  roles: ['Tài xế'],
};

const ORDER_ADDRESS = {
  province: 'Hà Nội',
  ward: 'Phường Hai Bà Trưng',
  street: 'Số 8 phố Hàng Bè',
};

async function buildServices(): Promise<{
  orders: OrdersService;
  shipments: ShipmentsService;
  drivers: DriversService;
  vehicles: VehiclesService;
  waves: DispatchWaveService;
  requestStore: DispatchWaveRequestStore;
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
  const shipmentStore = new InMemoryShipmentStore();
  const gate = new ShipmentGateAdapter(shipmentStore);
  const orders = new OrdersService(
    workflow,
    audit,
    inventory,
    address,
    instances,
    approvals,
    undefined,
    gate,
    channels,
  );
  const vehicles = new VehiclesService(audit, new InMemoryVehicleStore());
  await vehicles.onModuleInit();
  const driverStore = new InMemoryDriverStore();
  const drivers = new DriversService(audit, driverStore, vehicles);
  await drivers.onModuleInit();
  const events = new DeliveryEventsService(
    audit,
    new InMemoryDeliveryEventStore(),
    shipmentStore,
    driverStore,
  );
  await events.onModuleInit();
  const shipments = new ShipmentsService(
    orders,
    audit,
    workflow,
    shipmentStore,
    vehicles,
    drivers,
    events,
  );
  const requestStore = new InMemoryDispatchWaveRequestStore();
  const waves = new DispatchWaveService(
    orders,
    shipments,
    drivers,
    vehicles,
    audit,
    new InMemoryDispatchWaveStore(),
    requestStore,
  );
  await waves.onModuleInit();
  return { orders, shipments, drivers, vehicles, waves, requestStore };
}

// Tạo đơn rồi đi tới "Chờ điều xe": tạo -> kiểm tra -> chờ kho -> đóng
// gói -> chờ điều xe. deadline truyền vào để kiểm tra xếp theo mốc giao.
async function createOrderReady(
  orders: OrdersService,
  key: string,
  deadline?: string | null,
): Promise<Order> {
  const order = await orders.create(
    {
      idempotencyKey: key,
      customer: 'Hộ nước mắm A',
      channelId: 'K-1001',
      items: [{ sku: 'NM-40', quantity: 1 }],
      address: ORDER_ADDRESS,
      ...(deadline ? { deadline } : {}),
    },
    DISPATCHER,
  );
  const steps: Array<{ to: string; caller: Caller }> = [
    { to: 'Đã kiểm tra', caller: DISPATCHER },
    { to: 'Chờ kho', caller: DISPATCHER },
    { to: 'Đang đóng gói', caller: WAREHOUSE },
    { to: 'Chờ điều xe', caller: WAREHOUSE },
  ];
  for (const step of steps) {
    await orders.transition(order.id, { to: step.to }, step.caller);
  }
  return orders.findOne(order.id);
}

// Tạo đơn mới tạo (chưa tới Chờ điều xe) để làm đơn lỗi trong đợt.
async function createOrderNew(
  orders: OrdersService,
  key: string,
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

describe('DispatchWaveService', () => {
  it('suggest trả tối đa 10 đơn, xếp theo mốc giao sớm trước, đơn không mốc xuống cuối', async () => {
    const services = await buildServices();
    const deadlines = [
      '2026-12-27T10:00:00.000Z',
      '2026-12-24T10:00:00.000Z',
      null,
      '2026-12-25T10:00:00.000Z',
      null,
    ];
    const created: Order[] = [];
    for (let index = 0; index < 12; index++) {
      created.push(
        await createOrderReady(
          services.orders,
          `suggest-${index}`,
          deadlines[index % deadlines.length],
        ),
      );
    }
    const result = await services.waves.suggest({}, DISPATCHER);
    expect(result.orders).toHaveLength(10);
    const resultDeadlines = result.orders.map((order) => order.deadline);
    const dated = resultDeadlines.filter(
      (deadline): deadline is string => deadline !== null,
    );
    expect(dated).toEqual([...dated].sort());
    expect(resultDeadlines[resultDeadlines.length - 1]).toBeNull();
    // Tài xế gợi ý là tài xế seed đầu tiên còn rảnh, xe gợi ý là xe seed
    // đầu tiên còn sẵn sàng (tài xế seed chưa gán xe thường lái).
    expect(result.driverId).toBe('TX-1001');
    expect(result.vehicleId).toBe('XE-1001');
    expect(created).toHaveLength(12);
  });

  it('suggest ưu tiên xe thường lái của tài xế khi xe đó đang sẵn sàng', async () => {
    const services = await buildServices();
    await createOrderReady(services.orders, 'suggest-vehicle');
    await services.drivers.assignVehicle(
      'TX-1001',
      { vehicleId: 'XE-1003' },
      DISPATCHER,
    );
    const result = await services.waves.suggest({}, DISPATCHER);
    expect(result.driverId).toBe('TX-1001');
    expect(result.vehicleId).toBe('XE-1003');
  });

  it('suggest loại đơn đã có shipment đang chạy và đơn trong đợt đang giao', async () => {
    const services = await buildServices();
    const first = await createOrderReady(services.orders, 'skip-1');
    const second = await createOrderReady(services.orders, 'skip-2');
    const third = await createOrderReady(services.orders, 'skip-3');
    await services.shipments.create({ orderId: first.id }, DISPATCHER);
    const created = await services.waves.create(
      {
        driverId: 'TX-1001',
        vehicleId: 'XE-1001',
        orderIds: [second.id],
      },
      DISPATCHER,
    );
    expect(created.wave).not.toBeNull();
    const result = await services.waves.suggest({}, DISPATCHER);
    expect(result.orders.map((order) => order.id)).toEqual([third.id]);
    // Đơn thứ hai đã sang Đang giao theo đợt nên không còn là đơn chờ
    // tách, không nằm trong skipped (skipped chỉ tính đơn còn ở Chờ điều
    // xe mà không xét được).
    expect(result.skipped.map((item) => item.orderId)).toEqual([first.id]);
  });

  it('suggest với tài xế còn đợt đang giao thì 409', async () => {
    const services = await buildServices();
    const order = await createOrderReady(services.orders, 'suggest-busy');
    await services.waves.create(
      { driverId: 'TX-1001', vehicleId: 'XE-1001', orderIds: [order.id] },
      DISPATCHER,
    );
    await expect(
      services.waves.suggest({ driverId: 'TX-1001' }, DISPATCHER),
    ).rejects.toThrow('còn đợt đang giao');
  });

  it('create tạo đợt GX, điều 3 đơn cùng tài xế/xe, đơn sang Đang giao', async () => {
    const services = await buildServices();
    const orders = [
      await createOrderReady(services.orders, 'create-1'),
      await createOrderReady(services.orders, 'create-2'),
      await createOrderReady(services.orders, 'create-3'),
    ];
    const result = await services.waves.create(
      {
        driverId: 'TX-1001',
        vehicleId: 'XE-1001',
        orderIds: orders.map((order) => order.id),
      },
      DISPATCHER,
    );
    expect(result.wave).not.toBeNull();
    expect(result.wave?.id).toBe('GX-1001');
    expect(result.wave?.status).toBe('Đang giao');
    expect(result.wave?.items.map((item) => item.position)).toEqual([
      0, 1, 2,
    ]);
    expect(result.dispatched).toHaveLength(3);
    expect(result.failed).toEqual([]);
    expect(result.dispatched.every((item) => item.status === 'Đang giao')).toBe(
      true,
    );
    for (const order of orders) {
      expect((await services.orders.findOne(order.id)).state).toBe(
        'Đang giao',
      );
    }
    expect((await services.drivers.get('TX-1001')).status).toBe('Đang giao');
    expect((await services.vehicles.get('XE-1001')).status).toBe('Đang giao');
  });

  it('create quá 10 đơn thì 400, tài xế còn đợt đang giao thì 409', async () => {
    const services = await buildServices();
    const orders: Order[] = [];
    for (let index = 0; index < 11; index++) {
      orders.push(await createOrderReady(services.orders, `limit-${index}`));
    }
    await expect(
      services.waves.create(
        {
          driverId: 'TX-1001',
          vehicleId: 'XE-1001',
          orderIds: orders.map((order) => order.id),
        },
        DISPATCHER,
      ),
    ).rejects.toThrow('tối đa 10 đơn');
    const first = await services.waves.create(
      {
        driverId: 'TX-1001',
        vehicleId: 'XE-1001',
        orderIds: [orders[0].id],
      },
      DISPATCHER,
    );
    expect(first.wave).not.toBeNull();
    await expect(
      services.waves.create(
        {
          driverId: 'TX-1001',
          vehicleId: 'XE-1002',
          orderIds: [orders[1].id],
        },
        DISPATCHER,
      ),
    ).rejects.toThrow('còn đợt đang giao');
  });

  it('create đơn lỗi không chặn cả đợt: đợt vẫn tạo với đơn còn lại', async () => {
    const services = await buildServices();
    const good = await createOrderReady(services.orders, 'partial-1');
    const bad = await createOrderNew(services.orders, 'partial-2');
    const result = await services.waves.create(
      {
        driverId: 'TX-1001',
        vehicleId: 'XE-1001',
        orderIds: [good.id, bad.id],
      },
      DISPATCHER,
    );
    expect(result.wave).not.toBeNull();
    expect(result.wave?.items).toHaveLength(1);
    expect(result.wave?.items[0].orderId).toBe(good.id);
    expect(result.dispatched).toHaveLength(1);
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0].orderId).toBe(bad.id);
  });

  it('create toàn đơn lỗi thì không tạo đợt', async () => {
    const services = await buildServices();
    const bad = await createOrderNew(services.orders, 'all-bad');
    const result = await services.waves.create(
      {
        driverId: 'TX-1001',
        vehicleId: 'XE-1001',
        orderIds: [bad.id],
      },
      DISPATCHER,
    );
    expect(result.wave).toBeNull();
    expect(result.dispatched).toEqual([]);
    expect(result.failed).toHaveLength(1);
    expect(await services.waves.list(DISPATCHER)).toEqual([]);
  });

  it('create chặn vai không phải Điều phối viên trở lên', async () => {
    const services = await buildServices();
    const order = await createOrderReady(services.orders, 'role-1');
    await expect(
      services.waves.create(
        {
          driverId: 'TX-1001',
          vehicleId: 'XE-1001',
          orderIds: [order.id],
        },
        WAREHOUSE,
      ),
    ).rejects.toThrow('cần vai Điều phối viên trở lên');
  });

  it('myActive trả đợt của chính tài xế theo thứ tự giao, giao xong hết thì đợt Hoàn thành', async () => {
    const services = await buildServices();
    const driver = await services.drivers.create(
      { name: 'Nam', phone: '0901234567', username: 'nam' },
      DISPATCHER,
    );
    const vehicle = await services.vehicles.create(
      { plate: '29A-12345', type: 'Xe máy' },
      DISPATCHER,
    );
    const orders = [
      await createOrderReady(services.orders, 'active-1'),
      await createOrderReady(services.orders, 'active-2'),
    ];
    const created = await services.waves.create(
      {
        driverId: driver.id,
        vehicleId: vehicle.id,
        orderIds: orders.map((order) => order.id),
      },
      DISPATCHER,
    );
    const waveId = created.wave?.id ?? '';
    const active = await services.waves.myActive(DRIVER_NAM);
    expect(active).not.toBeNull();
    expect(active?.id).toBe(waveId);
    expect(active?.items.map((item) => item.orderId)).toEqual(
      orders.map((order) => order.id),
    );
    expect(active?.items[0].shipment.status).toBe('Đang giao');
    // Tài xế khác không thấy đợt này.
    expect(await services.waves.myActive(DRIVER_DEMO)).toBeNull();
    // Giao xong từng đơn: đợt vẫn Đang giao cho tới khi giao xong hết.
    for (const item of active?.items ?? []) {
      await services.shipments.deliver(
        item.shipment.id,
        { proofPhotoKey: 'proof-1' },
        DRIVER_NAM,
      );
    }
    expect(await services.waves.myActive(DRIVER_NAM)).toBeNull();
    expect((await services.waves.get(waveId, DISPATCHER)).status).toBe(
      'Hoàn thành',
    );
    expect(
      (await services.waves.get(waveId, DISPATCHER)).completedAt,
    ).not.toBeNull();
  });

  it('đợt hoàn thành khi đơn còn lại bị hủy theo ticket, không kẹt ở Đang giao', async () => {
    const services = await buildServices();
    const driver = await services.drivers.create(
      { name: 'Nam', phone: '0901234567', username: 'nam' },
      DISPATCHER,
    );
    const vehicle = await services.vehicles.create(
      { plate: '29A-12345', type: 'Xe máy' },
      DISPATCHER,
    );
    const orders = [
      await createOrderReady(services.orders, 'cancel-wave-1'),
      await createOrderReady(services.orders, 'cancel-wave-2'),
    ];
    const created = await services.waves.create(
      {
        driverId: driver.id,
        vehicleId: vehicle.id,
        orderIds: orders.map((order) => order.id),
      },
      DISPATCHER,
    );
    const waveId = created.wave?.id ?? '';
    const active = await services.waves.myActive(DRIVER_NAM);
    expect(active).not.toBeNull();
    // Giao xong đơn đầu.
    await services.shipments.deliver(
      active?.items[0].shipment.id ?? '',
      { proofPhotoKey: 'proof-1' },
      DRIVER_NAM,
    );
    expect((await services.waves.get(waveId, DISPATCHER)).status).toBe(
      'Đang giao',
    );
    // Đơn còn lại bị hủy theo ticket: shipment sang Đã hủy.
    const cancelled = await services.shipments.cancelForOrder(
      orders[1].id,
      'Đơn hủy theo ticket YC-032 đã duyệt.',
      MANAGER,
    );
    expect(cancelled).toHaveLength(1);
    expect(cancelled[0].status).toBe('Đã hủy');
    // Đợt tự hoàn thành, tài xế hết đợt đang chạy và nhận đợt mới được.
    expect(await services.waves.myActive(DRIVER_NAM)).toBeNull();
    expect((await services.waves.get(waveId, DISPATCHER)).status).toBe(
      'Hoàn thành',
    );
  });

  it('requestWave tối đa 1 đang chờ, còn đợt đang giao thì 409, Điều phối viên thấy tất cả', async () => {
    const services = await buildServices();
    await services.drivers.create(
      { name: 'Nam', phone: '0901234567', username: 'nam' },
      DISPATCHER,
    );
    const first = await services.waves.requestWave(DRIVER_NAM);
    expect(first.id).toBe('DQ-1001');
    expect(first.status).toBe('Chờ xử lý');
    await expect(services.waves.requestWave(DRIVER_NAM)).rejects.toThrow(
      'đã gửi yêu cầu',
    );
    expect(await services.waves.listWaveRequests(DISPATCHER)).toHaveLength(1);
    expect(await services.waves.listWaveRequests(DRIVER_NAM)).toHaveLength(1);
    expect(await services.waves.listWaveRequests(DRIVER_DEMO)).toHaveLength(0);
    await expect(services.waves.requestWave(WAREHOUSE)).rejects.toThrow(
      'chỉ dành cho vai',
    );
  });

  it('requestWave còn đợt đang giao thì 409', async () => {
    const services = await buildServices();
    const driver = await services.drivers.create(
      { name: 'Nam', phone: '0901234567', username: 'nam' },
      DISPATCHER,
    );
    const vehicle = await services.vehicles.create(
      { plate: '29A-12345', type: 'Xe máy' },
      DISPATCHER,
    );
    const order = await createOrderReady(services.orders, 'req-busy');
    await services.waves.create(
      { driverId: driver.id, vehicleId: vehicle.id, orderIds: [order.id] },
      DISPATCHER,
    );
    await expect(services.waves.requestWave(DRIVER_NAM)).rejects.toThrow(
      'còn đợt đang giao',
    );
  });

  it('yêu cầu nhận đợt mới tự xong khi tài xế được gồm trong đợt đã áp dụng', async () => {
    const services = await buildServices();
    const driver = await services.drivers.create(
      { name: 'Nam', phone: '0901234567', username: 'nam' },
      DISPATCHER,
    );
    const vehicle = await services.vehicles.create(
      { plate: '29A-12345', type: 'Xe máy' },
      DISPATCHER,
    );
    await services.waves.requestWave(DRIVER_NAM);
    const order = await createOrderReady(services.orders, 'req-resolve');
    const created = await services.waves.create(
      { driverId: driver.id, vehicleId: vehicle.id, orderIds: [order.id] },
      DISPATCHER,
    );
    expect(created.wave).not.toBeNull();
    expect(await services.waves.listWaveRequests(DISPATCHER)).toEqual([]);
    const all = await services.requestStore.list();
    expect(all).toHaveLength(1);
    expect(all[0].status).toBe('Đã xử lý');
    expect(all[0].resolvedWaveId).toBe(created.wave?.id);
    // Xong đợt cũ thì tài xế gửi yêu cầu mới được (không còn 409 trùng).
    const active = await services.waves.myActive(DRIVER_NAM);
    for (const item of active?.items ?? []) {
      await services.shipments.deliver(
        item.shipment.id,
        { proofPhotoKey: 'proof-1' },
        DRIVER_NAM,
      );
    }
    const again = await services.waves.requestWave(DRIVER_NAM);
    expect(again.id).toBe('DQ-1002');
  });

  it('Quản lý xem được danh sách đợt, tài xế không xem được', async () => {
    const services = await buildServices();
    const order = await createOrderReady(services.orders, 'manager-1');
    await services.waves.create(
      { driverId: 'TX-1001', vehicleId: 'XE-1001', orderIds: [order.id] },
      DISPATCHER,
    );
    expect(await services.waves.list(MANAGER)).toHaveLength(1);
    await expect(services.waves.list(DRIVER_NAM)).rejects.toThrow(
      'cần vai Điều phối viên trở lên',
    );
  });
});
