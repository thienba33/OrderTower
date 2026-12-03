// SPDX-License-Identifier: Apache-2.0
import type { Order } from '../orders/orders.types';
import {
  filterOrders,
  groupOrders,
  isOverdueOrder,
} from './assistant-order-query';

function order(overrides: Partial<Order> & { id: string }): Order {
  const { id, ...rest } = overrides;
  return {
    id,
    idempotencyKey: `key-${id}`,
    customer: 'Khách demo',
    phone: null,
    items: [],
    total: 100,
    deadline: null,
    channelId: 'K-1001',
    customerId: null,
    addressTrust: null,
    addressLatitude: null,
    addressLongitude: null,
    addressLevel: null,
    routedToCskhAt: null,
    workflowInstanceId: `WF-${id}`,
    state: 'Chờ kho',
    history: [],
    createdAt: '2026-11-20T08:00:00.000Z',
    updatedAt: '2026-11-20T09:00:00.000Z',
    ...rest,
  };
}

describe('assistant order query', () => {
  const orders = [
    order({
      id: 'DH-1',
      state: 'Đã giao',
      createdAt: '2026-11-01T08:00:00.000Z',
      deadline: '2026-11-02T08:00:00.000Z',
    }),
    order({
      id: 'DH-2',
      state: 'Chờ kho',
      channelId: 'K-2',
      createdAt: '2026-11-15T08:00:00.000Z',
      deadline: '2026-11-16T08:00:00.000Z',
    }),
    order({
      id: 'DH-3',
      state: 'Đang giao',
      channelId: 'K-2',
      createdAt: '2026-11-29T08:00:00.000Z',
      deadline: '2026-12-05T08:00:00.000Z',
    }),
  ];

  it('lọc state không dấu và channel', () => {
    expect(
      filterOrders(orders, { state: 'da giao' }).map((item) => item.id),
    ).toEqual(['DH-1']);
    expect(
      filterOrders(orders, { channelId: 'K-2' }).map((item) => item.id),
    ).toEqual(['DH-2', 'DH-3']);
  });

  it('lọc createdAt từ ngày đến ngày, bao gồm cả ngày cuối', () => {
    expect(
      filterOrders(orders, { from: '2026-11-15', to: '2026-11-29' }).map(
        (item) => item.id,
      ),
    ).toEqual(['DH-2', 'DH-3']);
  });

  it('overdue bỏ qua đơn đã giao/hoàn/hủy', () => {
    const now = Date.parse('2026-11-30T00:00:00.000Z');
    expect(isOverdueOrder(orders[0], now)).toBe(false);
    expect(isOverdueOrder(orders[1], now)).toBe(true);
    expect(
      filterOrders(orders, { overdueOnly: true }, now).map(
        (item) => item.id,
      ),
    ).toEqual(['DH-2']);
  });

  it('group theo state/channel', () => {
    expect(groupOrders(orders, 'state')).toHaveLength(3);
    expect(groupOrders(orders, 'state')).toEqual(
      expect.arrayContaining([
        { key: 'Đang giao', count: 1 },
        { key: 'Chờ kho', count: 1 },
        { key: 'Đã giao', count: 1 },
      ]),
    );
    expect(groupOrders(orders, 'channel')).toEqual([
      { key: 'K-2', count: 2 },
      { key: 'K-1001', count: 1 },
    ]);
  });
});
