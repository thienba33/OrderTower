// SPDX-License-Identifier: Apache-2.0
import type {
  OrderRestrictedGuard,
  RestrictedCreateCheck,
} from '../orders/order-restricted-guard';
import type { OrderStore } from '../orders/orders.types';
import type { ReturnStore } from '../returns/return.types';
import {
  computeStats,
  meetsBlockThreshold,
  statsReferenceNowMs,
} from './restricted-flag.stats';
import type { RestrictedFlagStore } from './restricted-flag.types';

// Adapter cho cổng phía đơn: đọc cờ, đơn và trả hàng qua kho, không qua
// RestrictedFlagsService, để không tạo vòng lặp service (OrdersService ->
// RestrictedFlagsService -> OrdersService). Đăng ký và export ở
// RestrictedFlagModule, OrdersModule lấy qua forwardRef; phía đơn chỉ
// thấy cổng, không thấy kho.
export class RestrictedGuardAdapter implements OrderRestrictedGuard {
  constructor(
    private readonly flags: RestrictedFlagStore,
    private readonly orders: OrderStore,
    private readonly returns: ReturnStore,
  ) {}

  async checkCreate(phone: string | null): Promise<RestrictedCreateCheck> {
    if (phone === null) {
      return { blocked: false };
    }
    const flags = await this.flags.list();
    const restricted = flags.some(
      (flag) => flag.customerPhone === phone && flag.status === 'Hạn chế',
    );
    if (!restricted) {
      return { blocked: false };
    }
    const allOrders = await this.orders.list();
    const allReturns = await this.returns.list();
    const stats = computeStats(
      phone,
      allOrders,
      allReturns,
      statsReferenceNowMs(allOrders),
    );
    if (!meetsBlockThreshold(stats)) {
      return { blocked: false };
    }
    return {
      blocked: true,
      message:
        `Khách đang trong danh sách hạn chế (${stats.ordersTotal} đơn, ` +
        `hoàn ${stats.returnCount} lần, tỷ lệ hoàn ${stats.returnTotal}%, ` +
        `không nhận ${stats.notReceivedCount} lần, ` +
        `tỷ lệ không nhận ${stats.notReceivedTotal}%) nên không tạo được ` +
        `đơn mới. Liên hệ telesale để giải quyết trước khi tạo đơn cho ` +
        `khách này.`,
    };
  }
}
