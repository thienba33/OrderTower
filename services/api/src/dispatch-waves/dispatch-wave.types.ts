// SPDX-License-Identifier: Apache-2.0
import type { Order } from '../orders/orders.types';
import type { Shipment } from '../shipments/shipment.types';

// Trạng thái đợt giao: 'Đang giao' sau khi áp dụng, 'Hoàn thành' khi mọi
// shipment trong đợt đã xong việc ('Đã giao' hoặc 'Đã hủy' khi đơn bị hủy
// theo ticket). Không có trạng thái chờ duyệt lưu bền: việc duyệt diễn ra
// ở modal client trước khi bấm áp dụng.
export type DispatchWaveStatus = 'Đang giao' | 'Hoàn thành';

// 1 đơn trong đợt, theo thứ tự giao (position 0 là giao đầu tiên).
export interface DispatchWaveItem {
  orderId: string;
  position: number;
  shipmentId: string;
}

// 1 đợt giao: tối đa 10 đơn, 1 tài xế, 1 xe.
export interface DispatchWave {
  id: string;
  driverId: string;
  vehicleId: string;
  status: DispatchWaveStatus;
  items: DispatchWaveItem[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

// Đợt kèm đơn và shipment từng mục, để màn tài xế hiện theo thứ tự giao
// mà không gọi thêm từng đơn.
export interface DispatchWaveItemDetail extends DispatchWaveItem {
  order: Order;
  shipment: Shipment;
}

export interface DispatchWaveDetail extends Omit<DispatchWave, 'items'> {
  items: DispatchWaveItemDetail[];
}

// Lối ra vào kho đợt giao. Hiện có bản bộ nhớ; bản Postgres lưu bền qua
// cùng interface này, service phía trên không đổi.
export interface DispatchWaveStore {
  save(wave: DispatchWave): Promise<void>;
  findById(id: string): Promise<DispatchWave | null>;
  list(): Promise<DispatchWave[]>;
}

// Yêu cầu nhận đợt mới của tài xế: tài xế giao xong đợt thì gửi yêu cầu
// để Điều phối viên biết mà chia đợt tiếp. Mỗi người tối đa 1 yêu cầu
// đang chờ; yêu cầu tự chuyển thành đã xử lý khi tài xế đó được gồm trong
// 1 đợt đã áp dụng.
export type DispatchWaveRequestStatus = 'Chờ xử lý' | 'Đã xử lý';

export interface DispatchWaveRequest {
  id: string;
  username: string;
  status: DispatchWaveRequestStatus;
  requestedAt: string;
  resolvedAt: string | null;
  resolvedWaveId: string | null;
}

// Lối ra vào kho yêu cầu nhận đợt mới. Hiện có bản bộ nhớ; bản Postgres
// lưu bền qua cùng interface này, service phía trên không đổi.
export interface DispatchWaveRequestStore {
  save(request: DispatchWaveRequest): Promise<void>;
  findPendingByUsername(username: string): Promise<DispatchWaveRequest | null>;
  listPending(): Promise<DispatchWaveRequest[]>;
  list(): Promise<DispatchWaveRequest[]>;
}
