// SPDX-License-Identifier: Apache-2.0
import {
  ASSISTANT_TOOL_NAMES,
  ASSISTANT_TOOLS,
  buildToolCatalog,
  isAssistantToolName,
  validateToolArgs,
} from './assistant-tools';

describe('assistant tool catalog', () => {
  it('có đủ operation trong OpenAPI và map sang tool', () => {
    expect(Object.keys(ASSISTANT_TOOLS).sort()).toEqual(
      [...ASSISTANT_TOOL_NAMES].sort(),
    );
    for (const name of ASSISTANT_TOOL_NAMES) {
      expect(ASSISTANT_TOOLS[name].description.length).toBeGreaterThan(10);
      expect(ASSISTANT_TOOLS[name].inputSchema.type).toBe('object');
    }
  });

  it('sinh prompt từ spec', () => {
    const catalog = buildToolCatalog();
    for (const name of ASSISTANT_TOOL_NAMES) {
      expect(catalog).toContain(name);
    }
    expect(catalog).toContain('search_orders');
    expect(catalog).toContain('propose_restock');
    expect(catalog).toContain('propose_order_cancel');
    expect(catalog).toContain('get_order_stats');
    expect(catalog).toContain('list_drivers');
    expect(catalog).toContain('list_vehicles');
    expect(catalog).toContain('search_inventory');
    expect(catalog).toContain('get_fleet_summary');
    expect(catalog).toContain('{orderId}');
    expect(catalog).toContain(
      '{state?, channelId?, from?, to?, overdueOnly?, limit?}',
    );
    expect(catalog).toContain('{query, limit?}');
  });

  it('nhận diện đúng tên tool', () => {
    expect(isAssistantToolName('get_order_detail')).toBe(true);
    expect(isAssistantToolName('search_orders')).toBe(true);
    expect(isAssistantToolName('propose_order_cancel')).toBe(true);
    expect(isAssistantToolName('confirm_order_cancel')).toBe(false);
    expect(isAssistantToolName('delete_order')).toBe(false);
  });

  it('validate args hợp lệ', () => {
    expect(
      validateToolArgs('get_order_detail', { orderId: 'DH-1009' }),
    ).toEqual({
      ok: true,
      args: { orderId: 'DH-1009' },
    });
    expect(
      validateToolArgs('search_orders', {
        state: 'Đã giao',
        limit: 5,
      }),
    ).toEqual({
      ok: true,
      args: { state: 'Đã giao', limit: 5 },
    });
    expect(
      validateToolArgs('propose_restock', { sku: 'CK-03', quantity: 10 }),
    ).toEqual({
      ok: true,
      args: { sku: 'CK-03', quantity: 10 },
    });
    expect(
      validateToolArgs('propose_order_cancel', {
        orderId: 'DH-1001',
        reason: 'Khách đổi ý',
      }),
    ).toEqual({
      ok: true,
      args: { orderId: 'DH-1001', reason: 'Khách đổi ý' },
    });
    expect(
      validateToolArgs('get_order_stats', { groupBy: 'channel' }),
    ).toEqual({
      ok: true,
      args: { groupBy: 'channel' },
    });
    expect(
      validateToolArgs('list_drivers', { status: 'Sẵn sàng', limit: 5 }),
    ).toEqual({
      ok: true,
      args: { status: 'Sẵn sàng', limit: 5 },
    });
    expect(
      validateToolArgs('list_vehicles', { status: 'Đang giao' }),
    ).toEqual({
      ok: true,
      args: { status: 'Đang giao' },
    });
    expect(
      validateToolArgs('search_inventory', { query: 'CK-03' }),
    ).toEqual({
      ok: true,
      args: { query: 'CK-03' },
    });
    expect(validateToolArgs('get_fleet_summary', {})).toEqual({
      ok: true,
      args: {},
    });
    expect(validateToolArgs('get_overdue_tasks', {})).toEqual({
      ok: true,
      args: {},
    });
  });

  it('từ chối args thiếu/sai kiểu/thừa field', () => {
    expect(validateToolArgs('get_order_detail', {}).ok).toBe(false);
    expect(validateToolArgs('get_order_detail', { orderId: 1 }).ok).toBe(
      false,
    );
    expect(
      validateToolArgs('get_order_detail', {
        orderId: 'DH-1009',
        extra: true,
      }).ok,
    ).toBe(false);
    expect(validateToolArgs('search_orders', { limit: 99 }).ok).toBe(false);
    expect(
      validateToolArgs('search_orders', { from: 'hom-qua' }).ok,
    ).toBe(false);
    expect(validateToolArgs('propose_restock', { sku: 'CK-03' }).ok).toBe(
      false,
    );
    expect(
      validateToolArgs('propose_restock', { sku: 'CK-03', quantity: 0 }).ok,
    ).toBe(false);
    expect(
      validateToolArgs('propose_order_cancel', { orderId: 'DH-1001' }).ok,
    ).toBe(false);
    expect(
      validateToolArgs('propose_order_cancel', {
        orderId: 'DH-1001',
        reason: 'x',
      }).ok,
    ).toBe(false);
    expect(
      validateToolArgs('propose_order_cancel', {
        orderId: 'DH-1001',
        reason: 'Khách đổi ý',
        extra: true,
      }).ok,
    ).toBe(false);
    expect(
      validateToolArgs('get_order_stats', { groupBy: 'week' }).ok,
    ).toBe(false);
    expect(validateToolArgs('search_inventory', {}).ok).toBe(false);
    expect(
      validateToolArgs('search_inventory', { query: 'x', limit: 99 }).ok,
    ).toBe(false);
    expect(
      validateToolArgs('get_fleet_summary', { unexpected: true }).ok,
    ).toBe(false);
    expect(
      validateToolArgs('get_overdue_tasks', { unexpected: true }).ok,
    ).toBe(false);
  });
});
