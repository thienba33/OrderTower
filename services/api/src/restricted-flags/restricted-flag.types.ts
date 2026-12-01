// SPDX-License-Identifier: Apache-2.0

import type { Order } from '../orders/orders.types';

// Trạng thái xử lý của 1 cờ hạn chế. Chỉ 3 trạng thái đầu là đang hoạt
// động: đơn đã có cờ ở 1 trong 3 trạng thái này thì không tạo thêm cờ mới
// cho đơn đó. Cờ đã kiểm tra hoặc đã hủy thì đơn được tạo cờ mới.
export type RestrictedFlagStatus =
  | 'Hoàn nhiều lần'
  | 'Hạn chế'
  | 'Đã kiểm tra'
  | 'Đã hủy'
  | 'Chờ duyệt thêm';

// Nguồn phát hiện cờ. Bản này chỉ CSKH báo tay (xem README); 2 nguồn còn
// lại dành cho hệ thống và AI gắn cờ sau.
export type RestrictedFlagSource = 'AI cảnh báo' | 'Hệ thống' | 'CSKH';

// Một cờ hạn chế: 1 đơn bị rà soát vì khách hoàn nhiều lần. Cờ gắn với
// đơn, không gắn trực tiếp với khách: khách vào danh sách hạn chế khi 1 cờ
// của họ được duyệt (trạng thái "Hạn chế"). SĐT chụp lại từ đơn lúc tạo cờ
// vì đơn mẫu không mang customerId; SĐT cũng là khóa nối để tính tỷ lệ
// hoàn (xem README).
export interface RestrictedFlag {
  id: string;
  orderId: string;
  customerId: string | null;
  customerPhone: string | null;
  status: RestrictedFlagStatus;
  source: RestrictedFlagSource;
  reason: string | null;
  createdBy: string;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateRestrictedFlagInput {
  orderId: string;
  reason?: string;
}

export interface ReasonInput {
  reason: string;
}

// Tỷ lệ hoàn của khách gắn với cờ, tính trực tiếp lúc đọc từ đơn và trả
// hàng, không lưu bền (xem README).
export interface RestrictedFlagStats {
  // Tỷ lệ hoàn trong 30 ngày qua: số trả hàng tạo trong 30 ngày qua của
  // khách chia số đơn tạo trong 30 ngày qua của khách, nhân 100, làm tròn.
  // 0 khi khách không có đơn nào trong 30 ngày qua.
  return1m: number;
  // Tỷ lệ hoàn trong 90 ngày qua, tính cùng cách với cửa sổ 90 ngày.
  return3m: number;
  // Số đơn của khách tạo trong 90 ngày qua.
  orders3m: number;
  // Tổng số đơn của khách (mọi trạng thái, mọi thời gian).
  ordersTotal: number;
  // Số trả hàng của khách (mọi thời gian).
  returnCount: number;
  // Tỷ lệ hoàn trên tổng số đơn, làm tròn. 0 khi khách chưa có đơn nào.
  returnTotal: number;
  // Số lần giao thất bại của khách (mọi thời gian): mỗi lần đơn đi từ
  // "Đang giao" về "Chờ điều xe" trong lịch sử đơn.
  notReceivedCount: number;
  // Tỷ lệ không nhận hàng trên tổng số đơn, làm tròn. 0 khi khách chưa
  // có đơn nào.
  notReceivedTotal: number;
  // Khách có đạt ngưỡng hạn chế không: từ 5 đơn trở lên và tỷ lệ hoàn
  // trên tổng số đơn trên 70%, hoặc tỷ lệ không nhận hàng từ 60%.
  meetsThreshold: boolean;
  // Ngưỡng nào đạt: 'return' (hoàn trên 70%), 'notReceived' (không nhận
  // từ 60%). Rỗng khi chưa đạt ngưỡng hoặc chưa đủ 5 đơn.
  thresholdMet: Array<'return' | 'notReceived'>;
}

// Mức ưu tiên của cờ trong danh sách hạn chế, tính từ số liệu khách và
// ngưỡng chặn tạo đơn (xem restricted-flag.stats.ts): đạt ngưỡng chặn
// (từ 7 đơn trở lên và tỷ lệ hoàn hoặc không nhận từ 90%) thì Cao, còn
// lại Thấp. Chỉ xét số liệu, không xét trạng thái cờ.
export type RestrictedFlagPriority = 'Cao' | 'Thấp';

// Cờ kèm đơn đầy đủ và tỷ lệ hoàn của khách: dạng trả về của list/get.
export interface RestrictedFlagDetail extends RestrictedFlag {
  order: Order;
  stats: RestrictedFlagStats;
  priority: RestrictedFlagPriority;
}

// Lối ra vào kho cờ hạn chế. Hiện có bản bộ nhớ; bản Postgres lưu bền qua
// cùng interface này, service phía trên không đổi. Mọi phương thức đều bất
// đồng bộ vì kho Postgres cần chờ truy vấn.
export interface RestrictedFlagStore {
  save(flag: RestrictedFlag): Promise<void>;
  findById(id: string): Promise<RestrictedFlag | null>;
  findByOrderId(orderId: string): Promise<RestrictedFlag[]>;
  list(): Promise<RestrictedFlag[]>;
}
