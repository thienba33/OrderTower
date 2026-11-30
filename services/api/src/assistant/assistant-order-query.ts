// SPDX-License-Identifier: Apache-2.0
import type { Order } from '../orders/orders.types';
import { normalizeText } from './assistant-text';

const COMPLETED_STATES = new Set(['Hoàn', 'Đã giao', 'Hủy']);

export interface OrderSearchFilters {
  state?: string;
  channelId?: string;
  from?: string;
  to?: string;
  overdueOnly?: boolean;
}

export type OrderGroupBy = 'state' | 'channel';

export interface OrderGroupCount {
  key: string;
  count: number;
}

function parseBound(value: string | undefined, endOfDay: boolean): number | null {
  if (!value) {
    return null;
  }
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(
    dateOnly && endOfDay ? `${value}T23:59:59.999Z` : value,
  );
  const time = date.getTime();
  return Number.isNaN(time) ? null : time;
}

export function isOverdueOrder(
  order: Order,
  now = Date.now(),
): boolean {
  if (!order.deadline || COMPLETED_STATES.has(order.state)) {
    return false;
  }
  const deadline = Date.parse(order.deadline);
  return Number.isFinite(deadline) && deadline < now;
}

export function filterOrders(
  orders: Order[],
  filters: OrderSearchFilters,
  now = Date.now(),
): Order[] {
  const from = parseBound(filters.from, false);
  const to = parseBound(filters.to, true);
  const state = filters.state
    ? normalizeText(filters.state.trim())
    : undefined;
  return orders.filter((order) => {
    if (state && normalizeText(order.state) !== state) {
      return false;
    }
    if (filters.channelId && order.channelId !== filters.channelId) {
      return false;
    }
    const created = Date.parse(order.createdAt);
    if (from !== null && Number.isFinite(created) && created < from) {
      return false;
    }
    if (to !== null && Number.isFinite(created) && created > to) {
      return false;
    }
    if (filters.overdueOnly && !isOverdueOrder(order, now)) {
      return false;
    }
    return true;
  });
}

export function groupOrders(
  orders: Order[],
  groupBy: OrderGroupBy,
): OrderGroupCount[] {
  const counts = new Map<string, number>();
  for (const order of orders) {
    const key =
      groupBy === 'state'
        ? order.state
        : (order.channelId ?? 'Chưa gán kênh');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}
