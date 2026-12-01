// SPDX-License-Identifier: Apache-2.0
import { referenceDateOf } from '../bi/bi.compute';
import type { Order } from '../orders/orders.types';
import type { Return } from '../returns/return.types';
import type { RestrictedFlagStats } from './restricted-flag.types';

// Ngưỡng hạn chế (quy tắc Sơn chốt 01/12/2026): chỉ đáng hạn chế khi
// khách có từ 5 đơn trở lên và 1 trong 2 điều đúng, tính trên tổng số
// đơn của khách: tỷ lệ hoàn trên 70%, hoặc tỷ lệ không nhận hàng
// (bôm hàng) từ 60% trở lên. Số 5 là đề xuất của trợ lý, Sơn chưa phản
// đối; đổi ở đây thì cả thống kê, cảnh báo và seed đều theo.
export const RESTRICTED_MIN_ORDERS = 5;
export const RESTRICTED_RETURN_RATE_THRESHOLD = 70;
export const RESTRICTED_NOT_RECEIVED_RATE_THRESHOLD = 60;

const DAY_MS = 24 * 60 * 60 * 1000;

// Ngưỡng chặn tạo đơn (quy tắc Sơn chốt 01/12/2026, khác ngưỡng cảnh báo
// 5 đơn ở trên): khách đang có cờ "Hạn chế" VÀ có từ 7 đơn trở lên VÀ
// tỷ lệ hoàn trên tổng số đơn từ 90% HOẶC tỷ lệ không nhận hàng từ 90%
// thì không tạo được đơn mới. Khách có tỷ lệ cực đoan nhưng chưa có cờ
// thì vẫn tạo đơn được; cờ là quyết định duyệt tay, không phải đo tự
// động. Ngưỡng xét trên tỷ lệ đã làm tròn, khớp số hiện ở màn hình.
export const RESTRICTED_BLOCK_MIN_ORDERS = 7;
export const RESTRICTED_BLOCK_RATE = 90;

// Khách có đạt ngưỡng chặn tạo đơn không: từ 7 đơn trở lên và tỷ lệ hoàn
// hoặc tỷ lệ không nhận hàng trên tổng số đơn từ 90%. Chỉ xét số liệu,
// không xét trạng thái cờ; phía tạo đơn kiểm tra thêm cờ "Hạn chế".
export function meetsBlockThreshold(stats: RestrictedFlagStats): boolean {
  if (stats.ordersTotal < RESTRICTED_BLOCK_MIN_ORDERS) {
    return false;
  }
  return (
    stats.returnTotal >= RESTRICTED_BLOCK_RATE ||
    stats.notReceivedTotal >= RESTRICTED_BLOCK_RATE
  );
}

// Mốc neo cửa sổ 1 tháng/3 tháng: cuối ngày tham chiếu đóng băng của bộ
// dữ liệu (hàm referenceDateOf của BI: ngày tạo đơn mới nhất trong số
// đơn đã vào luồng, 11/12/2026 với dữ liệu mẫu), để số demo không trôi
// theo ngày thật. Không có đơn nào thì dùng thời điểm hiện tại.
export function statsReferenceNowMs(allOrders: Order[]): number {
  const referenceDate = referenceDateOf(allOrders);
  if (referenceDate === null) {
    return Date.now();
  }
  return Date.parse(`${referenceDate}T00:00:00.000Z`) + DAY_MS;
}

// Số lần giao thất bại của 1 đơn: mỗi lần đơn đi từ "Đang giao" về
// "Chờ điều xe" trong lịch sử đơn (xem shipment.service fail(): đó là
// đường duy nhất quay lại Chờ điều xe từ Đang giao, guard "giao thất
// bại, có lý do"). Dữ liệu không phân biệt khách từ chối nhận với lỗi
// giao khác (lý do là chuỗi tự gõ) nên đếm mọi lần giao thất bại và gọi
// chung là "không nhận hàng"; seed dùng lý do "Khách không nghe máy,
// hẹn giao lại.".
export function failedDeliveryCount(order: Order): number {
  return order.history.filter(
    (entry) => entry.from === 'Đang giao' && entry.to === 'Chờ điều xe',
  ).length;
}

function rate(numerator: number, denominator: number): number {
  if (denominator === 0) {
    return 0;
  }
  return Math.round((numerator / denominator) * 100);
}

// Tỷ lệ hoàn của khách gắn với cờ, tính trực tiếp lúc đọc từ đơn và trả
// hàng, không lưu bền. Khóa nối là SĐT (đơn mẫu không mang customerId, xem
// README). Tử số đếm trả hàng tạo trong cửa sổ của khách (trả hàng gắn với
// khách qua đơn của khách, kể cả đơn tạo trước cửa sổ); mẫu số đếm đơn tạo
// trong cửa sổ của khách. 0 khi khách không có đơn nào trong cửa sổ.
// Thêm số liệu toàn thời gian (tổng số đơn, tỷ lệ hoàn và tỷ lệ không
// nhận hàng trên tổng số đơn) và cờ meetsThreshold theo ngưỡng trên;
// ngưỡng xét trên tỷ lệ đã làm tròn, khớp số hiện ở màn hình.
export function computeStats(
  phone: string | null,
  allOrders: Order[],
  allReturns: Return[],
  now: number = Date.now(),
): RestrictedFlagStats {
  const empty: RestrictedFlagStats = {
    return1m: 0,
    return3m: 0,
    orders3m: 0,
    ordersTotal: 0,
    returnCount: 0,
    returnTotal: 0,
    notReceivedCount: 0,
    notReceivedTotal: 0,
    meetsThreshold: false,
    thresholdMet: [],
  };
  if (phone === null) {
    return empty;
  }
  const customerOrders = allOrders.filter(
    (order) => order.phone === phone,
  );
  const orderIds = new Set(customerOrders.map((order) => order.id));
  const inWindow = (iso: string, days: number): boolean =>
    now - Date.parse(iso) <= days * DAY_MS;
  const orders30 = customerOrders.filter((order) =>
    inWindow(order.createdAt, 30),
  );
  const orders90 = customerOrders.filter((order) =>
    inWindow(order.createdAt, 90),
  );
  const returns30 = allReturns.filter(
    (ret) =>
      orderIds.has(ret.orderId) && inWindow(ret.createdAt, 30),
  );
  const returns90 = allReturns.filter(
    (ret) =>
      orderIds.has(ret.orderId) && inWindow(ret.createdAt, 90),
  );
  const returnCount = allReturns.filter((ret) =>
    orderIds.has(ret.orderId),
  ).length;
  const notReceivedCount = customerOrders.reduce(
    (sum, order) => sum + failedDeliveryCount(order),
    0,
  );
  const returnTotal = rate(returnCount, customerOrders.length);
  const notReceivedTotal = rate(notReceivedCount, customerOrders.length);
  const thresholdMet: Array<'return' | 'notReceived'> = [];
  if (customerOrders.length >= RESTRICTED_MIN_ORDERS) {
    if (returnTotal > RESTRICTED_RETURN_RATE_THRESHOLD) {
      thresholdMet.push('return');
    }
    if (notReceivedTotal >= RESTRICTED_NOT_RECEIVED_RATE_THRESHOLD) {
      thresholdMet.push('notReceived');
    }
  }
  return {
    return1m: rate(returns30.length, orders30.length),
    return3m: rate(returns90.length, orders90.length),
    orders3m: orders90.length,
    ordersTotal: customerOrders.length,
    returnCount,
    returnTotal,
    notReceivedCount,
    notReceivedTotal,
    meetsThreshold: thresholdMet.length > 0,
    thresholdMet,
  };
}
