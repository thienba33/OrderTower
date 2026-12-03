// SPDX-License-Identifier: Apache-2.0
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestDbService } from '../db/test-helpers';
import { InventoryService } from './inventory.service';
import { PostgresInventoryStore } from './inventory.store';

describe('InventoryService', () => {
  const originalSeedPath = process.env.INVENTORY_SEED_PATH;
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'inventory-test-'));
  });

  afterEach(() => {
    if (originalSeedPath === undefined) {
      delete process.env.INVENTORY_SEED_PATH;
    } else {
      process.env.INVENTORY_SEED_PATH = originalSeedPath;
    }
    rmSync(tempDir, { recursive: true, force: true });
  });

  async function loadService(): Promise<InventoryService> {
    const service = new InventoryService();
    await service.onModuleInit();
    return service;
  }

  it('nạp seed trong repo: 40 SKU, NM-40 còn 452 chai', async () => {
    const service = await loadService();
    expect(await service.list()).toHaveLength(40);
    expect(await service.get('NM-40')).toMatchObject({
      sku: 'NM-40',
      stock: 452,
      reserved: 0,
    });
    expect(await service.get('XX-00')).toBeNull();
  });

  it('seed nạp đúng giá: cả 40 SKU đều có giá', async () => {
    const service = await loadService();
    expect((await service.get('NM-25'))?.unitPrice).toBe(93000);
    expect((await service.get('NM-40'))?.unitPrice).toBe(142000);
    expect((await service.get('NM-15'))?.unitPrice).toBe(64000);
    expect((await service.get('HS-KHO'))?.unitPrice).toBe(105000);
    // Giá mẫu của 29 SKU mới: kiểm tra điểm vài SKU đại diện.
    expect((await service.get('NM-35'))?.unitPrice).toBe(118000);
    expect((await service.get('HS-TOM'))?.unitPrice).toBe(245000);
    expect((await service.get('DT-SAC'))?.unitPrice).toBe(189000);
    // 7 SKU gốc nay đã có giá (điền giá 01/12/2026, nội suy theo thang
    // giá các món cùng loại), không còn SKU nào chưa có giá trong seed.
    const expected: Record<string, number> = {
      'MT-08': 55000,
      'CK-03': 65000,
      'NM-30': 105000,
      'NM-45': 155000,
      'MT-12': 95000,
      'HS-MUC': 150000,
      'CK-07': 105000,
    };
    for (const [sku, price] of Object.entries(expected)) {
      expect((await service.get(sku))?.unitPrice).toBe(price);
    }
  });

  it('đủ hàng khi số lượng nhỏ hơn tồn kho', async () => {
    const service = await loadService();
    expect(
      await service.checkSufficient([{ sku: 'NM-40', quantity: 2 }]),
    ).toEqual({ sufficient: true, lacking: [] });
  });

  it('thiếu hàng khi vượt tồn kho hoặc SKU không có', async () => {
    const service = await loadService();
    const over = await service.checkSufficient([{ sku: 'NM-40', quantity: 9999 }]);
    expect(over.sufficient).toBe(false);
    expect(over.lacking[0].available).toBe(452);
    const unknown = await service.checkSufficient([{ sku: 'XX-00', quantity: 1 }]);
    expect(unknown.sufficient).toBe(false);
    expect(unknown.lacking[0].available).toBeNull();
  });

  it('giữ hàng chỉ tăng số đã giữ, kho chưa trừ, giá còn nguyên', async () => {
    const service = await loadService();
    await service.reserve([{ sku: 'NM-40', quantity: 2 }]);
    expect(await service.get('NM-40')).toMatchObject({ stock: 452, reserved: 2, unitPrice: 142000 });
    await expect(
      service.reserve([{ sku: 'NM-40', quantity: 9999 }]),
    ).rejects.toThrow('chỉ còn 450');
  });

  it('kiểm tra đủ hàng tính theo khả dụng (stock - reserved)', async () => {
    const service = await loadService();
    await service.reserve([{ sku: 'NM-40', quantity: 400 }]);
    const over = await service.checkSufficient([{ sku: 'NM-40', quantity: 100 }]);
    expect(over.sufficient).toBe(false);
    expect(over.lacking[0].available).toBe(52);
    expect(
      await service.checkSufficient([{ sku: 'NM-40', quantity: 52 }]),
    ).toEqual({ sufficient: true, lacking: [] });
  });

  it('chuyển giữ thành xuất kho: trừ cả stock và reserved', async () => {
    const service = await loadService();
    await service.reserve([{ sku: 'NM-40', quantity: 2 }]);
    expect(await service.get('NM-40')).toMatchObject({ stock: 452, reserved: 2 });
    await service.consumeReserved([{ sku: 'NM-40', quantity: 2 }]);
    expect(await service.get('NM-40')).toMatchObject({ stock: 450, reserved: 0 });
  });

  it('trả hàng đã giữ: chỉ trừ reserved, kho không đổi', async () => {
    const service = await loadService();
    await service.reserve([{ sku: 'NM-40', quantity: 2 }]);
    await service.release([{ sku: 'NM-40', quantity: 2 }]);
    expect(await service.get('NM-40')).toMatchObject({ stock: 452, reserved: 0 });
  });

  it('trả hàng về kho: chỉ cộng stock, số đã giữ không đổi', async () => {
    const service = await loadService();
    // Mô phỏng đơn đã đóng gói: giữ rồi xuất kho (stock 450, giữ 0).
    await service.reserve([{ sku: 'NM-40', quantity: 2 }]);
    await service.consumeReserved([{ sku: 'NM-40', quantity: 2 }]);
    expect(await service.get('NM-40')).toMatchObject({ stock: 450, reserved: 0 });
    // Hoàn hàng / hủy sau đóng gói: hàng vật lý trả về kho.
    await service.restockReturned([{ sku: 'NM-40', quantity: 2 }]);
    expect(await service.get('NM-40')).toMatchObject({ stock: 452, reserved: 0 });
  });

  it('trả hàng về kho cho SKU không có trong kho thì bỏ qua, không chặn', async () => {
    const service = await loadService();
    await service.restockReturned([{ sku: 'XX-00', quantity: 1 }]);
    expect(await service.get('NM-40')).toMatchObject({ stock: 452, reserved: 0 });
  });

  it('bản sao trả ra không làm đổi tồn kho trong service', async () => {
    const service = await loadService();
    const listed = await service.list();
    listed[0].stock = 0;
    expect((await service.get(listed[0].sku))?.stock).toBeGreaterThan(0);
  });

  it('tệp seed sai hình dạng thì chặn khởi động', async () => {
    const path = join(tempDir, 'inventory.test.json');
    writeFileSync(
      path,
      JSON.stringify({
        items: [{ sku: 'NM-40', name: 'Nước mắm', unit: 'chai', stock: -1 }],
      }),
    );
    process.env.INVENTORY_SEED_PATH = path;
    const service = new InventoryService();
    await expect(service.onModuleInit()).rejects.toThrow('số nguyên không âm');
  });

  it('tệp seed sai giá thì chặn khởi động', async () => {
    const path = join(tempDir, 'inventory-price.test.json');
    writeFileSync(
      path,
      JSON.stringify({
        items: [{ sku: 'NM-40', name: 'Nước mắm', unit: 'chai', stock: 452, unitPrice: -1 }],
      }),
    );
    process.env.INVENTORY_SEED_PATH = path;
    const service = new InventoryService();
    await expect(service.onModuleInit()).rejects.toThrow('số nguyên không âm');
  });

  it('nhập thêm hàng tăng tồn kho, số đã giữ và giá còn nguyên', async () => {
    const service = await loadService();
    const caller = { userId: 'u1', username: 'demo.warehouse-staff', roles: ['Nhân viên kho'] };
    const updated = await service.restock('NM-40', { quantity: 50, reason: 'Theo đề xuất BI DX-1001' }, caller);
    expect(updated).toMatchObject({ sku: 'NM-40', stock: 502, reserved: 0, unitPrice: 142000 });
    expect(await service.get('NM-40')).toMatchObject({ stock: 502 });
  });

  it('nhập thêm hàng với số lượng không dương thì 400', async () => {
    const service = await loadService();
    const caller = { userId: 'u1', username: 'demo.warehouse-staff', roles: ['Nhân viên kho'] };
    await expect(service.restock('NM-40', { quantity: 0 }, caller)).rejects.toThrow('số nguyên dương');
    await expect(service.restock('NM-40', { quantity: -5 }, caller)).rejects.toThrow('số nguyên dương');
    await expect(service.restock('NM-40', { quantity: 1.5 }, caller)).rejects.toThrow('số nguyên dương');
  });

  it('nhập thêm hàng cho SKU không có trong kho thì 404', async () => {
    const service = await loadService();
    const caller = { userId: 'u1', username: 'demo.warehouse-staff', roles: ['Nhân viên kho'] };
    await expect(service.restock('XX-00', { quantity: 10 }, caller)).rejects.toThrow('Không tìm thấy SKU XX-00');
  });

  it('tạo sản phẩm mới: reserved 0, có giá thì lưu giá, không giá thì null', async () => {
    const service = await loadService();
    const caller = { userId: 'u1', username: 'demo.warehouse-staff', roles: ['Nhân viên kho'] };
    const created = await service.create(
      { sku: 'NM-99', name: 'Nước mắm 99 độ 500ml', unit: 'chai', unitPrice: 99000, stock: 10 },
      caller,
    );
    expect(created).toEqual({
      sku: 'NM-99',
      name: 'Nước mắm 99 độ 500ml',
      unit: 'chai',
      unitPrice: 99000,
      stock: 10,
      reserved: 0,
    });
    expect(await service.list()).toHaveLength(41);
    expect(await service.get('NM-99')).toMatchObject({ stock: 10, reserved: 0 });
    const noPrice = await service.create(
      { sku: 'MT-99', name: 'Mắm tôm 99g', unit: 'hũ', stock: 0 },
      caller,
    );
    expect(noPrice).toMatchObject({ sku: 'MT-99', unitPrice: null, stock: 0, reserved: 0 });
  });

  it('tạo sản phẩm trùng mã SKU thì 409', async () => {
    const service = await loadService();
    const caller = { userId: 'u1', username: 'demo.warehouse-staff', roles: ['Nhân viên kho'] };
    await expect(
      service.create({ sku: 'NM-40', name: 'Tên khác', unit: 'chai', stock: 1 }, caller),
    ).rejects.toThrow('SKU NM-40 đã tồn tại');
    expect(await service.list()).toHaveLength(40);
  });

  it('tạo sản phẩm thiếu mã/tên/đơn vị thì 400', async () => {
    const service = await loadService();
    const caller = { userId: 'u1', username: 'demo.warehouse-staff', roles: ['Nhân viên kho'] };
    await expect(
      service.create({ sku: '   ', name: 'Tên', unit: 'chai', stock: 1 }, caller),
    ).rejects.toThrow('Mã SKU không được để trống');
    await expect(
      service.create({ sku: 'NM-99', name: '', unit: 'chai', stock: 1 }, caller),
    ).rejects.toThrow('Tên sản phẩm không được để trống');
    await expect(
      service.create({ sku: 'NM-99', name: 'Tên', unit: '  ', stock: 1 }, caller),
    ).rejects.toThrow('Đơn vị không được để trống');
  });

  it('tạo sản phẩm với tồn đầu kỳ âm, không nguyên hoặc thiếu thì 400', async () => {
    const service = await loadService();
    const caller = { userId: 'u1', username: 'demo.warehouse-staff', roles: ['Nhân viên kho'] };
    await expect(
      service.create({ sku: 'NM-99', name: 'Tên', unit: 'chai', stock: -1 }, caller),
    ).rejects.toThrow('số nguyên không âm');
    await expect(
      service.create({ sku: 'NM-99', name: 'Tên', unit: 'chai', stock: 1.5 }, caller),
    ).rejects.toThrow('số nguyên không âm');
    await expect(
      service.create({ sku: 'NM-99', name: 'Tên', unit: 'chai', stock: undefined as unknown as number }, caller),
    ).rejects.toThrow('số nguyên không âm');
  });

  it('tạo sản phẩm với đơn giá âm thì 400', async () => {
    const service = await loadService();
    const caller = { userId: 'u1', username: 'demo.warehouse-staff', roles: ['Nhân viên kho'] };
    await expect(
      service.create({ sku: 'NM-99', name: 'Tên', unit: 'chai', unitPrice: -1000, stock: 1 }, caller),
    ).rejects.toThrow('Đơn giá phải là số nguyên không âm');
  });

  it('tạo sản phẩm ghi audit inventory.created với tồn đầu kỳ', async () => {
    const appended: Array<Record<string, unknown>> = [];
    const audit = {
      append: async (input: Record<string, unknown>) => {
        appended.push(input);
        return undefined;
      },
    };
    const service = new InventoryService(
      undefined,
      audit as unknown as import('../audit/audit.service').AuditService,
    );
    await service.onModuleInit();
    const caller = { userId: 'u1', username: 'demo.warehouse-staff', roles: ['Nhân viên kho'] };
    await service.create(
      { sku: 'NM-99', name: 'Nước mắm 99 độ 500ml', unit: 'chai', unitPrice: 99000, stock: 10 },
      caller,
    );
    expect(appended).toHaveLength(1);
    expect(appended[0]).toMatchObject({
      actor: 'demo.warehouse-staff',
      role: 'Nhân viên kho',
      action: 'inventory.created',
    });
    expect(String(appended[0].detail)).toContain('NM-99');
    expect(String(appended[0].detail)).toContain('10 chai');
  });

  it('sửa đơn giá: giá mới lưu lại, tồn kho và số đã giữ không đổi', async () => {
    const service = await loadService();
    const caller = { userId: 'u1', username: 'demo.warehouse-staff', roles: ['Nhân viên kho'] };
    const updated = await service.updatePrice('NM-25', { unitPrice: 100000 }, caller);
    expect(updated).toMatchObject({
      sku: 'NM-25',
      unitPrice: 100000,
      stock: 496,
      reserved: 0,
    });
    expect(await service.get('NM-25')).toMatchObject({
      unitPrice: 100000,
      stock: 496,
      reserved: 0,
    });
  });

  it('sửa đơn giá về null thì xóa giá về chưa biết giá', async () => {
    const service = await loadService();
    const caller = { userId: 'u1', username: 'demo.warehouse-staff', roles: ['Nhân viên kho'] };
    const updated = await service.updatePrice('NM-25', { unitPrice: null }, caller);
    expect(updated).toMatchObject({ sku: 'NM-25', unitPrice: null, stock: 496 });
  });

  it('sửa đơn giá âm, không nguyên hoặc thiếu thì 400', async () => {
    const service = await loadService();
    const caller = { userId: 'u1', username: 'demo.warehouse-staff', roles: ['Nhân viên kho'] };
    await expect(
      service.updatePrice('NM-25', { unitPrice: -1000 }, caller),
    ).rejects.toThrow('Đơn giá phải là số nguyên không âm');
    await expect(
      service.updatePrice('NM-25', { unitPrice: 1.5 }, caller),
    ).rejects.toThrow('Đơn giá phải là số nguyên không âm');
    await expect(
      service.updatePrice('NM-25', {} as unknown as { unitPrice: number | null }, caller),
    ).rejects.toThrow('Đơn giá phải là số nguyên không âm');
    expect((await service.get('NM-25'))?.unitPrice).toBe(93000);
  });

  it('sửa đơn giá cho SKU không có trong kho thì 404', async () => {
    const service = await loadService();
    const caller = { userId: 'u1', username: 'demo.warehouse-staff', roles: ['Nhân viên kho'] };
    await expect(
      service.updatePrice('XX-00', { unitPrice: 1000 }, caller),
    ).rejects.toThrow('Không tìm thấy SKU XX-00');
  });

  it('sửa đơn giá ghi audit inventory.price-updated với giá cũ -> giá mới', async () => {
    const appended: Array<Record<string, unknown>> = [];
    const audit = {
      append: async (input: Record<string, unknown>) => {
        appended.push(input);
        return undefined;
      },
    };
    const service = new InventoryService(
      undefined,
      audit as unknown as import('../audit/audit.service').AuditService,
    );
    await service.onModuleInit();
    const caller = { userId: 'u1', username: 'demo.warehouse-staff', roles: ['Nhân viên kho'] };
    await service.updatePrice('NM-25', { unitPrice: 100000 }, caller);
    expect(appended).toHaveLength(1);
    expect(appended[0]).toMatchObject({
      actor: 'demo.warehouse-staff',
      role: 'Nhân viên kho',
      action: 'inventory.price-updated',
    });
    expect(String(appended[0].detail)).toContain('NM-25');
    expect(String(appended[0].detail)).toContain('93000');
    expect(String(appended[0].detail)).toContain('100000');
  });

  it('nhập thêm hàng ghi audit inventory.restocked với tồn kho trước/sau', async () => {
    const appended: Array<Record<string, unknown>> = [];
    const audit = {
      append: async (input: Record<string, unknown>) => {
        appended.push(input);
        return undefined;
      },
    };
    const service = new InventoryService(
      undefined,
      audit as unknown as import('../audit/audit.service').AuditService,
    );
    await service.onModuleInit();
    const caller = { userId: 'u1', username: 'demo.warehouse-staff', roles: ['Nhân viên kho'] };
    await service.restock('NM-40', { quantity: 50, reason: 'Theo đề xuất BI DX-1001' }, caller);
    expect(appended).toHaveLength(1);
    expect(appended[0]).toMatchObject({
      actor: 'demo.warehouse-staff',
      role: 'Nhân viên kho',
      action: 'inventory.restocked',
    });
    expect(String(appended[0].detail)).toContain('NM-40');
    expect(String(appended[0].detail)).toContain('452 -> 502');
  });
});

describe('PostgresInventoryStore', () => {
  it('nạp seed khi bảng trống, lần 2 không đặt lại số lượng', async () => {
    const db = await createTestDbService();
    const service = new InventoryService(new PostgresInventoryStore(db));
    await service.onModuleInit();
    expect((await service.list())).toHaveLength(40);
    expect(await service.get('NM-40')).toMatchObject({
      sku: 'NM-40',
      name: 'Nước mắm 40 độ 500ml',
      unit: 'chai',
      unitPrice: 142000,
      stock: 452,
      reserved: 0,
    });
    await service.reserve([{ sku: 'NM-40', quantity: 2 }]);
    // Khởi động lại trên cùng DB: không nạp lại seed, không đặt lại kho.
    await service.onModuleInit();
    expect((await service.list())).toHaveLength(40);
    expect(await service.get('NM-40')).toMatchObject({
      stock: 452,
      reserved: 2,
      unitPrice: 142000,
    });
  });

  it('giữ hàng còn nguyên sau khi mở service mới trên cùng DB', async () => {
    const db = await createTestDbService();
    const store = new PostgresInventoryStore(db);
    const first = new InventoryService(store);
    await first.onModuleInit();
    await first.reserve([{ sku: 'NM-40', quantity: 2 }]);
    const second = new InventoryService(store);
    await second.onModuleInit();
    expect(await second.get('NM-40')).toMatchObject({
      stock: 452,
      reserved: 2,
      unitPrice: 142000,
    });
  });

  it('tệp seed sai thì chặn khởi động cả khi dùng kho Postgres', async () => {
    const db = await createTestDbService();
    const path = join(
      mkdtempSync(join(tmpdir(), 'inventory-pg-test-')),
      'bad.json',
    );
    writeFileSync(
      path,
      JSON.stringify({
        items: [{ sku: 'NM-40', name: 'Nước mắm', unit: 'chai', stock: -1 }],
      }),
    );
    process.env.INVENTORY_SEED_PATH = path;
    try {
      const service = new InventoryService(new PostgresInventoryStore(db));
      await expect(service.onModuleInit()).rejects.toThrow(
        'số nguyên không âm',
      );
    } finally {
      delete process.env.INVENTORY_SEED_PATH;
    }
  });
});
