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
import type { Shipment } from '../shipments/shipment.types';
import { VehiclesService } from '../vehicles/vehicle.service';
import { InMemoryVehicleStore } from '../vehicles/vehicle.store';
import { WorkflowInstanceService } from '../workflow/instance.service';
import { InMemoryWorkflowInstanceStore } from '../workflow/instance.store';
import { WorkflowService } from '../workflow/workflow.service';

const DISPATCHER: Caller = {
  userId: 'user-son',
  username: 'son',
  roles: ['Điều phối viên'],
};
const WAREHOUSE: Caller = {
  userId: 'user-minh',
  username: 'minh',
  roles: ['Nhân viên kho'],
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
  return { orders, shipments, drivers, vehicles };
}

// Tạo đơn rồi đi tới "Chờ điều xe" và tạo shipment cho đơn.
async function createShipmentReady(
  services: Awaited<ReturnType<typeof buildServices>>,
  key: string,
): Promise<{ order: Order; shipment: Shipment }> {
  const order = await services.orders.create(
    {
      idempotencyKey: key,
      customer: 'Hộ nước mắm A',
      channelId: 'K-1001',
      items: [{ sku: 'NM-40', quantity: 1 }],
      address: ORDER_ADDRESS,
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
    await services.orders.transition(order.id, { to: step.to }, step.caller);
  }
  const shipment = await services.shipments.create(
    { orderId: order.id },
    DISPATCHER,
  );
  return { order, shipment };
}

describe('ShipmentsService.dispatchBatch', () => {
  it('điều 3 đơn cùng tài xế/xe trong 1 lần gọi, tài xế/xe bận 1 lần cuối', async () => {
    const services = await buildServices();
    const ready = [
      await createShipmentReady(services, 'batch-1'),
      await createShipmentReady(services, 'batch-2'),
      await createShipmentReady(services, 'batch-3'),
    ];
    const result = await services.shipments.dispatchBatch(
      ready.map((item) => item.shipment.id),
      { driverId: 'TX-1001', vehicleId: 'XE-1001' },
      DISPATCHER,
    );
    expect(result.dispatched).toHaveLength(3);
    expect(result.failed).toEqual([]);
    expect(result.dispatched.every((item) => item.status === 'Đang giao')).toBe(
      true,
    );
    expect(
      result.dispatched.every(
        (item) => item.driverId === 'TX-1001' && item.vehicleId === 'XE-1001',
      ),
    ).toBe(true);
    for (const item of ready) {
      expect((await services.orders.findOne(item.order.id)).state).toBe(
        'Đang giao',
      );
    }
    // Tài xế + xe bận sau cả đợt: gọi dispatchBatch lần nữa cho đơn mới
    // thì bước kiểm tra đầu chặn luôn vì tài xế đã bận.
    const extra = await createShipmentReady(services, 'batch-4');
    await expect(
      services.shipments.dispatchBatch(
        [extra.shipment.id],
        { driverId: 'TX-1001', vehicleId: 'XE-1001' },
        DISPATCHER,
      ),
    ).rejects.toThrow('đang ở trạng thái "Đang giao"');
    expect((await services.drivers.get('TX-1001')).status).toBe('Đang giao');
    expect((await services.vehicles.get('XE-1001')).status).toBe('Đang giao');
  });

  it('shipment lỗi trạng thái thì vào failed, các shipment còn lại vẫn điều', async () => {
    const services = await buildServices();
    const good = await createShipmentReady(services, 'batch-fail-1');
    const bad = await createShipmentReady(services, 'batch-fail-2');
    await services.shipments.cancel(bad.shipment.id, { reason: 'Hủy' }, DISPATCHER);
    const result = await services.shipments.dispatchBatch(
      [good.shipment.id, bad.shipment.id],
      { driverId: 'TX-1001', vehicleId: 'XE-1001' },
      DISPATCHER,
    );
    expect(result.dispatched.map((item) => item.id)).toEqual([
      good.shipment.id,
    ]);
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0].shipmentId).toBe(bad.shipment.id);
    expect((await services.drivers.get('TX-1001')).status).toBe('Đang giao');
  });

  it('tài xế không sẵn sàng thì cả đợt không điều, không shipment nào đổi', async () => {
    const services = await buildServices();
    const ready = await createShipmentReady(services, 'batch-driver-busy');
    await services.drivers.rest('TX-1001', DISPATCHER);
    await expect(
      services.shipments.dispatchBatch(
        [ready.shipment.id],
        { driverId: 'TX-1001', vehicleId: 'XE-1001' },
        DISPATCHER,
      ),
    ).rejects.toThrow('đang ở trạng thái "Tạm nghỉ"');
    expect((await services.shipments.get(ready.shipment.id)).status).toBe(
      'Chờ điều xe',
    );
    expect((await services.orders.findOne(ready.order.id)).state).toBe(
      'Chờ điều xe',
    );
  });

  it('danh sách rỗng thì 400, sai vai thì 409', async () => {
    const services = await buildServices();
    await expect(
      services.shipments.dispatchBatch([], { driverId: 'TX-1001', vehicleId: 'XE-1001' }, DISPATCHER),
    ).rejects.toThrow('ít nhất 1 shipment');
    const ready = await createShipmentReady(services, 'batch-role');
    await expect(
      services.shipments.dispatchBatch(
        [ready.shipment.id],
        { driverId: 'TX-1001', vehicleId: 'XE-1001' },
        WAREHOUSE,
      ),
    ).rejects.toThrow('cần vai Điều phối viên');
  });
});
