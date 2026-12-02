// SPDX-License-Identifier: Apache-2.0

// Hình API cho màn Điều xe theo đợt: đợt giao, gợi ý đợt, yêu cầu nhận
// đợt mới. Đơn lấy từ app/orders/orders-types.ts, shipment lấy từ màn
// chi tiết đơn.
import type { ApiOrder } from "../orders/orders-types";
import type {
  ApiDriver,
  ApiShipment,
  ApiVehicle,
} from "../orders/[id]/order-detail-types";

export type { ApiDriver, ApiOrder, ApiShipment, ApiVehicle };

export type DispatchWaveStatus = "Đang giao" | "Hoàn thành";

export interface ApiDispatchWaveItem {
  orderId: string;
  position: number;
  shipmentId: string;
}

export interface ApiDispatchWave {
  id: string;
  driverId: string;
  vehicleId: string;
  status: DispatchWaveStatus;
  items: ApiDispatchWaveItem[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export type DispatchWaveRequestStatus = "Chờ xử lý" | "Đã xử lý";

export interface ApiDispatchWaveRequest {
  id: string;
  username: string;
  status: DispatchWaveRequestStatus;
  requestedAt: string;
  resolvedAt: string | null;
  resolvedWaveId: string | null;
}

export interface ApiDispatchSuggest {
  orders: ApiOrder[];
  driverId: string | null;
  vehicleId: string | null;
  skipped: { orderId: string; reason: string }[];
}

export interface ApiDispatchCreateResult {
  wave: ApiDispatchWave | null;
  dispatched: ApiShipment[];
  failed: { orderId: string; reason: string }[];
}

// Lỗi tải danh sách điều xe: hết phiên thì hiện link đăng nhập lại, lỗi
// khác thì báo tải lại trang. null là tải được.
export type DispatchWavesError = "unauthorized" | "load-failed";
