// SPDX-License-Identifier: Apache-2.0
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AddressService } from '../address/address.service';
import { ApprovalService } from '../approvals/approval.service';
import { InMemoryApprovalStore } from '../approvals/approval.store';
import { AssignmentsService } from '../assignments/assignment.service';
import { InMemoryAssignmentStore } from '../assignments/assignment.store';
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import { ChannelsService } from '../channels/channel.service';
import { InMemoryChannelStore } from '../channels/channel.store';
import { CustomersService } from '../customers/customer.service';
import { InMemoryCustomerStore } from '../customers/customer.store';
import { DeliveryEventsService } from '../delivery-events/delivery-event.service';
import { InMemoryDeliveryEventStore } from '../delivery-events/delivery-event.store';
import type { DeliveryEventStore } from '../delivery-events/delivery-event.types';
import { DriversService } from '../drivers/driver.service';
import { InMemoryDriverStore } from '../drivers/driver.store';
import type { DriverStore } from '../drivers/driver.types';
import { InventoryService } from '../inventory/inventory.service';
import { InMemoryInventoryStore } from '../inventory/inventory.store';
import { OrdersService } from '../orders/orders.service';
import { ReturnGateAdapter } from '../returns/return-gate.adapter';
import { ReturnsService } from '../returns/return.service';
import { InMemoryReturnStore } from '../returns/return.store';
import type { ReturnStore } from '../returns/return.types';
import { RestrictedFlagsService } from '../restricted-flags/restricted-flag.service';
import { InMemoryRestrictedFlagStore } from '../restricted-flags/restricted-flag.store';
import { ShipmentGateAdapter } from '../shipments/shipment-gate.adapter';
import { ShipmentsService } from '../shipments/shipment.service';
import { InMemoryShipmentStore } from '../shipments/shipment.store';
import type { ShipmentStore } from '../shipments/shipment.types';
import { VehiclesService } from '../vehicles/vehicle.service';
import { InMemoryVehicleStore } from '../vehicles/vehicle.store';
import { WorkflowInstanceService } from '../workflow/instance.service';
import { InMemoryWorkflowInstanceStore } from '../workflow/instance.store';
import { WorkflowService } from '../workflow/workflow.service';
import { HistoricalSeedService } from './historical-seed.service';

// Dựng toàn bộ service trên bộ nhớ, giống khởi động thật: kho, kênh, xe,
// tài xế và 8 đơn demo đều nạp từ tệp seed thật; cổng shipment và cổng
// trả hàng dùng adapter thật trên cùng kho để chuyển đơn theo sự kiện
// shipment và đóng đơn bằng returnId chạy như chạy thật.
async function buildStack() {
  const workflow = new WorkflowService();
  workflow.onModuleInit();
  const audit = new AuditService();
  const inventory = new InventoryService(new InMemoryInventoryStore());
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
  const shipmentStore: ShipmentStore = new InMemoryShipmentStore();
  const returnStore: ReturnStore = new InMemoryReturnStore();
  const driverStore: DriverStore = new InMemoryDriverStore();
  const orders = new OrdersService(
    workflow,
    audit,
    inventory,
    address,
    instances,
    approvals,
    undefined,
    new ShipmentGateAdapter(shipmentStore),
    channels,
    customers,
    new ReturnGateAdapter(returnStore),
  );
  await orders.onModuleInit();
  const vehicles = new VehiclesService(audit, new InMemoryVehicleStore());
  await vehicles.onModuleInit();
  const drivers = new DriversService(audit, driverStore, vehicles);
  await drivers.onModuleInit();
  const returns = new ReturnsService(orders, audit, returnStore);
  await returns.onModuleInit();
  const eventStore: DeliveryEventStore = new InMemoryDeliveryEventStore();
  const deliveryEvents = new DeliveryEventsService(
    audit,
    eventStore,
    shipmentStore,
    driverStore,
  );
  await deliveryEvents.onModuleInit();
  const shipments = new ShipmentsService(
    orders,
    audit,
    workflow,
    shipmentStore,
    vehicles,
    drivers,
    deliveryEvents,
  );
  await shipments.onModuleInit();
  const flags = new RestrictedFlagsService(
    orders,
    returns,
    audit,
    new InMemoryRestrictedFlagStore(),
  );
  await flags.onModuleInit();
  const assignments = new AssignmentsService(
    orders,
    audit,
    new InMemoryAssignmentStore(),
  );
  await assignments.onModuleInit();
  const seed = new HistoricalSeedService(
    orders,
    shipments,
    returns,
    inventory,
    flags,
    assignments,
  );
  return {
    orders,
    shipments,
    returns,
    inventory,
    audit,
    deliveryEvents,
    drivers,
    vehicles,
    flags,
    assignments,
    seed,
  };
}

const COORDINATOR: Caller = {
  userId: 'son',
  username: 'son',
  roles: ['Điều phối viên'],
};

// 5 tài khoản kho demo nhận phân đơn seed, giống danh sách demo ở màn
// phân phối đơn hàng.
const WAREHOUSE_ACCOUNTS = [
  'demo.warehouse-staff',
  'demo.warehouse-staff-2',
  'demo.warehouse-staff-3',
  'demo.warehouse-staff-4',
  'demo.warehouse-staff-5',
];

describe('HistoricalSeedService', () => {
  it('nạp 112 đơn lịch sử qua đường dịch vụ thật, tổng 120 đơn', async () => {
    const { orders, shipments, returns, inventory, audit, seed, drivers, vehicles } =
      await buildStack();
    await seed.onApplicationBootstrap();

    const all = await orders.list();
    expect(all).toHaveLength(120);
    const historical = all.filter((order) => order.id.startsWith('LS-'));
    expect(historical).toHaveLength(112);
    expect(historical[0].id).toBe('LS-1001');
    expect(historical[historical.length - 1].id).toBe('LS-1112');
    // 8 đơn demo còn nguyên, đơn tạo tay đầu tiên sau seed vẫn DH-1009.
    expect(
      all
        .filter((order) => order.id.startsWith('DH-'))
        .map((order) => order.id),
    ).toEqual([
      'DH-1001',
      'DH-1002',
      'DH-1003',
      'DH-1004',
      'DH-1005',
      'DH-1006',
      'DH-1007',
      'DH-1008',
    ]);
    const manual = await orders.create(
      {
        idempotencyKey: 'manual-sau-seed',
        customer: 'Hộ nước mắm A',
        channelId: 'K-1001',
        items: [{ sku: 'NM-40', quantity: 1 }],
      },
      COORDINATOR,
    );
    expect(manual.id).toBe('DH-1009');

    // Phân bố 9 trạng thái đúng như tệp seed.
    const distribution = new Map<string, number>();
    for (const order of historical) {
      distribution.set(
        order.state,
        (distribution.get(order.state) ?? 0) + 1,
      );
    }
    expect(Object.fromEntries(distribution)).toEqual({
      Hoàn: 63,
      'Đã giao': 9,
      'Đang giao': 4,
      'Chờ điều xe': 8,
      'Đang đóng gói': 8,
      'Chờ kho': 8,
      'Đã kiểm tra': 5,
      'Mới tạo': 4,
      Hủy: 3,
    });

    // Tồn kho khả dụng sau seed giữ nguyên số liệu đóng băng 02/11/2026.
    const nm25 = await inventory.get('NM-25');
    expect(nm25?.stock).toBe(486);
    const hsKho = await inventory.get('HS-KHO');
    expect(hsKho?.stock).toBe(304);
    const nm40 = await inventory.get('NM-40');
    expect(nm40?.stock).toBe(452);
    expect((await inventory.list()).length).toBe(40);

    // Shipment: 72 đơn đã giao hàng (63 Hoàn + 9 Đã giao), 4 đơn còn
    // đang giao giữ 4 tài xế và 4 xe, 2 shipment giao thất bại.
    expect(
      (await shipments.list({ status: 'Đã giao' })).length,
    ).toBe(72);
    expect(
      (await shipments.list({ status: 'Đang giao' })).length,
    ).toBe(4);
    expect(
      (await shipments.list({ status: 'Giao thất bại' })).length,
    ).toBe(3);

    // Seed mới để 1 cặp TX-1001/XE-1001 sẵn sàng cho demo; 4 cặp còn lại
    // đang giữ 4 đơn Đang giao.
    expect((await drivers.get('TX-1001')).status).toBe('Sẵn sàng');
    expect((await vehicles.get('XE-1001')).status).toBe('Sẵn sàng');

    // Trả hàng: 13 đơn, đúng kết quả từng loại; trả hàng chờ xử lý chỉ
    // ở đơn còn Đã giao, trả hàng đã quyết định chỉ ở đơn đã Hoàn.
    const allReturns = await returns.list();
    expect(allReturns).toHaveLength(13);
    const outcomes = new Map<string, number>();
    for (const ret of allReturns) {
      outcomes.set(ret.status, (outcomes.get(ret.status) ?? 0) + 1);
    }
    expect(Object.fromEntries(outcomes)).toEqual({
      'Đã hoàn tiền': 5,
      'Đã duyệt': 3,
      'Chờ xử lý': 3,
      'Đã từ chối': 2,
    });
    for (const ret of allReturns) {
      const order = await orders.findOne(ret.orderId);
      if (ret.status === 'Chờ xử lý') {
        expect(order.state).toBe('Đã giao');
      } else {
        expect(order.state).toBe('Hoàn');
      }
    }

    // Mọi thời điểm đều không vượt quá mốc chạy seed 23/11/2026 00:00
    // UTC, lịch sử đơn tăng dần theo luồng, audit vẫn kiểm tra được.
    const cap = Date.parse('2026-11-23T00:00:00.000Z');
    for (const order of historical) {
      expect(Date.parse(order.createdAt)).toBeLessThanOrEqual(cap);
      let previous = 0;
      for (const step of order.history) {
        const at = Date.parse(step.at);
        expect(at).toBeGreaterThanOrEqual(previous);
        expect(at).toBeLessThanOrEqual(cap);
        previous = at;
      }
    }
    expect((await audit.verify()).valid).toBe(true);
  });

  it('nạp 4 cờ hạn chế mẫu đúng trạng thái và đúng đơn', async () => {
    const { orders, flags, seed } = await buildStack();
    await seed.onApplicationBootstrap();

    const all = await flags.list();
    expect(all).toHaveLength(4);
    expect(all.map((flag) => flag.id)).toEqual([
      'HG-1001',
      'HG-1002',
      'HG-1003',
      'HG-1004',
    ]);
    // Mã LS theo thứ tự nạp nên đối chiếu cờ với đơn qua idempotencyKey.
    const orderIdByKey = new Map(
      (await orders.list()).map((order) => [order.idempotencyKey, order.id]),
    );
    const byId = new Map(all.map((flag) => [flag.id, flag]));
    expect(byId.get('HG-1001')).toMatchObject({
      orderId: orderIdByKey.get('hist-order-103'),
      status: 'Hạn chế',
    });
    expect(byId.get('HG-1002')).toMatchObject({
      orderId: orderIdByKey.get('hist-order-3'),
      status: 'Chờ duyệt thêm',
    });
    expect(byId.get('HG-1003')).toMatchObject({
      orderId: orderIdByKey.get('hist-order-26'),
      status: 'Hoàn nhiều lần',
    });
    expect(byId.get('HG-1004')).toMatchObject({
      orderId: orderIdByKey.get('hist-order-24'),
      status: 'Đã kiểm tra',
    });
    // Mọi cờ đều do CSKH báo tay, người tạo là seed; cờ đã duyệt và cờ
    // đã kiểm tra ghi người quyết định, 2 cờ đang chờ thì chưa.
    for (const flag of all) {
      expect(flag.source).toBe('CSKH');
      expect(flag.createdBy).toBe('seed');
    }
    expect(byId.get('HG-1001')?.decidedBy).toBe('seed');
    expect(byId.get('HG-1004')?.decidedBy).toBe('seed');
    expect(byId.get('HG-1002')?.decidedBy).toBeNull();
    expect(byId.get('HG-1003')?.decidedBy).toBeNull();
  });

  it('8 đơn Đang đóng gói đều có 1 phân đơn kho đang xử lý, đơn Chờ kho chưa có phân đơn', async () => {
    const { orders, seed, assignments } = await buildStack();
    await seed.onApplicationBootstrap();

    // Đơn chỉ sang Đang đóng gói khi đã có nhân viên kho được giao, nên
    // mỗi đơn đang đóng gói phải có đúng 1 phân đơn kho Đang xử lý. Tính
    // 8 đơn lịch sử cộng thêm đơn demo DH-1007 cũng đang đóng gói.
    const packing = (await orders.list()).filter(
      (order) =>
        order.id.startsWith('LS-') && order.state === 'Đang đóng gói',
    );
    expect(packing).toHaveLength(8);
    const assignees = new Set<string>();
    for (const order of packing) {
      const found = await assignments.list({
        orderId: order.id,
        kind: 'warehouse',
      });
      expect(found).toHaveLength(1);
      expect(found[0].status).toBe('Đang xử lý');
      expect(WAREHOUSE_ACCOUNTS).toContain(found[0].assignedTo);
      assignees.add(found[0].assignedTo);
    }
    // Chia đều cho 5 tài khoản kho demo: 8 phân đơn nên cả 5 người đều
    // có đơn, không dồn hết vào 1 người.
    expect(assignees.size).toBe(5);
    // Đơn demo DH-1007 cũng đang đóng gói: có đúng 1 phân đơn kho Đang
    // xử lý, gán cho 1 trong 5 tài khoản kho demo.
    const demoPacking = await assignments.list({
      orderId: 'DH-1007',
      kind: 'warehouse',
    });
    expect(demoPacking).toHaveLength(1);
    expect(demoPacking[0].status).toBe('Đang xử lý');
    expect(WAREHOUSE_ACCOUNTS).toContain(demoPacking[0].assignedTo);
    // Đơn Chờ kho vẫn chưa có phân đơn, chờ Điều phối viên chia.
    const waiting = (await orders.list()).filter(
      (order) => order.id.startsWith('LS-') && order.state === 'Chờ kho',
    );
    expect(waiting).toHaveLength(8);
    for (const order of waiting) {
      expect(
        await assignments.list({ orderId: order.id, kind: 'warehouse' }),
      ).toHaveLength(0);
    }
  });

  it('đồng bộ logic mới: đơn Mới tạo chưa có tin cậy, đơn Đã kiểm tra trở đi không rủi ro cao', async () => {
    const { orders, seed } = await buildStack();
    await seed.onApplicationBootstrap();

    const all = await orders.list();
    // Đơn Mới tạo chỉ lưu chuỗi thô, chưa tách, chưa chấm điểm.
    const fresh = all.filter((order) => order.state === 'Mới tạo');
    expect(fresh.length).toBeGreaterThan(0);
    for (const order of fresh) {
      expect(order.addressTrust).toBeNull();
      expect(order.addressLevel).toBeNull();
    }
    // Đơn đã qua vòng phân tách địa chỉ (Đã kiểm tra trở đi) không được
    // ở mức rủi ro cao.
    const checked = all.filter((order) => order.state !== 'Mới tạo');
    expect(checked.length).toBeGreaterThan(0);
    for (const order of checked) {
      expect(order.addressTrust).not.toBeNull();
      expect(order.addressTrust as number).toBeGreaterThanOrEqual(70);
      expect(order.addressLevel).not.toBe('Rủi ro cao');
    }
  });

  it('chạy lại thì bỏ qua, không nạp trùng', async () => {
    const { orders, flags, seed } = await buildStack();
    await seed.onApplicationBootstrap();
    await seed.onApplicationBootstrap();
    expect((await orders.list()).length).toBe(120);
    expect((await flags.list()).length).toBe(4);
  });

  it('kho thiếu SKU thì bỏ qua, không ném lỗi', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'seed-thieu-sku-'));
    try {
      const path = join(dir, 'historical-orders.seed.json');
      writeFileSync(
        path,
        JSON.stringify({
          items: [
            {
              idempotencyKey: 'hist-thieu-sku',
              customer: 'Hộ nước mắm A',
              channelId: 'K-1001',
              items: [{ sku: 'SKU-KHONG-CO', quantity: 1 }],
              createdAt: '2026-11-20T02:00:00.000Z',
              targetState: 'Mới tạo',
            },
          ],
        }),
      );
      process.env.HISTORICAL_SEED_PATH = path;
      const { orders, seed } = await buildStack();
      await expect(seed.onApplicationBootstrap()).resolves.toBeUndefined();
      expect((await orders.list()).length).toBe(8);
    } finally {
      delete process.env.HISTORICAL_SEED_PATH;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('generate-sample-data', () => {
  it('chạy 2 lần ra cùng kết quả byte giống nhau', () => {
    const script = join(
      __dirname,
      '..',
      '..',
      '..',
      '..',
      'scripts',
      'generate-sample-data.mjs',
    );
    const dirA = mkdtempSync(join(tmpdir(), 'seed-a-'));
    const dirB = mkdtempSync(join(tmpdir(), 'seed-b-'));
    try {
      execFileSync(process.execPath, [script, '--out', dirA], {
        encoding: 'utf-8',
      });
      execFileSync(process.execPath, [script, '--out', dirB], {
        encoding: 'utf-8',
      });
      expect(
        readFileSync(join(dirA, 'inventory.seed.json'), 'utf-8'),
      ).toBe(readFileSync(join(dirB, 'inventory.seed.json'), 'utf-8'));
      expect(
        readFileSync(join(dirA, 'historical-orders.seed.json'), 'utf-8'),
      ).toBe(
        readFileSync(join(dirB, 'historical-orders.seed.json'), 'utf-8'),
      );
      const inventory = JSON.parse(
        readFileSync(join(dirA, 'inventory.seed.json'), 'utf-8') as string,
      ) as { items: unknown[] };
      const historical = JSON.parse(
        readFileSync(
          join(dirA, 'historical-orders.seed.json'),
          'utf-8',
        ) as string,
      ) as { items: unknown[] };
      expect(inventory.items).toHaveLength(40);
      expect(historical.items).toHaveLength(112);
    } finally {
      rmSync(dirA, { recursive: true, force: true });
      rmSync(dirB, { recursive: true, force: true });
    }
  });
});
