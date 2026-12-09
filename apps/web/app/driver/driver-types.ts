// SPDX-License-Identifier: Apache-2.0

// Hình API của màn Tài xế: tài xế khớp theo username đăng nhập, shipment
// của tài xế, đơn của từng shipment. Kiểu DriverOrder trong data/driver.ts
// là dữ liệu mẫu đóng băng nên không dùng lại ở đây; 2 màn này đọc API
// thật. ApiOrderDetail, ApiShipment, ApiDriver, ApiVehicle dùng lại từ màn
// chi tiết đơn, ApiInventoryItem dùng lại từ màn danh sách đơn.
import type { ApiInventoryItem } from "../orders/orders-types";
import type {
  ApiDriver,
  ApiOrderDetail,
  ApiShipment,
  ApiShipmentStatus,
  ApiVehicle,
} from "../orders/[id]/order-detail-types";

export type { ApiDriver, ApiInventoryItem, ApiOrderDetail, ApiShipment, ApiShipmentStatus, ApiVehicle };

// Su kien giao hang cua mot shipment (ghi boi tai xe hoac he thong).
export interface ApiDeliveryEvent {
  id: string;
  shipmentId: string;
  orderId: string;
  type: string;
  note: string | null;
  proofPhotoKey: string | null;
  by: string;
  role: string;
  at: string;
  createdAt: string;
}

// Nhãn hiển thị cho trạng thái shipment trên màn tài xế. "Giao thất bại"
// hiện là "Giao không thành công" như khung mẫu.
export const DRIVER_SHIPMENT_LABEL: Record<ApiShipmentStatus, string> = {
  "Chờ điều xe": "Chờ điều xe",
  "Đang giao": "Đang giao",
  "Đã giao": "Đã giao",
  "Giao thất bại": "Giao không thành công",
  "Đã hủy": "Đã hủy",
};

export const DRIVER_SHIPMENT_PILL: Record<ApiShipmentStatus, string> = {
  "Chờ điều xe": "bg-amber-50 text-amber-800",
  "Đang giao": "bg-sky-50 text-sky-700",
  "Đã giao": "bg-emerald-50 text-emerald-700",
  "Giao thất bại": "bg-red-50 text-red-700",
  "Đã hủy": "bg-slate-100 text-slate-700",
};

// Shipment đang hoạt động (hiện ở tab Đơn) và đã kết thúc (tab Lịch sử).
export const ACTIVE_SHIPMENT_STATUSES: ApiShipmentStatus[] = [
  "Chờ điều xe",
  "Đang giao",
];
export const FINISHED_SHIPMENT_STATUSES: ApiShipmentStatus[] = [
  "Đã giao",
  "Giao thất bại",
  "Đã hủy",
];

// 1 thẻ đơn trong danh sách tài xế: shipment của tài xế + thông tin đơn
// lấy từ API đơn.
export interface DriverOrderCard {
  orderId: string;
  shipmentId: string;
  shipmentStatus: ApiShipmentStatus;
  address: string;
  deadline: string | null;
  itemsText: string;
  customer: string;
  phone: string | null;
  total: number;
}

// 1 mục trong đợt giao của tài xế: đơn + shipment theo thứ tự giao.
export interface ApiDispatchWaveItemDetail {
  orderId: string;
  position: number;
  shipmentId: string;
  order: ApiOrderDetail;
  shipment: ApiShipment;
}

// Đợt giao đang chạy của tài xế, kèm đơn + shipment từng mục theo thứ tự
// giao; null khi tài xế không còn đợt đang giao.
export interface ApiDispatchWaveDetail {
  id: string;
  driverId: string;
  vehicleId: string;
  status: "Đang giao" | "Hoàn thành";
  items: ApiDispatchWaveItemDetail[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export type DriverListView =
  | { kind: "login" }
  | { kind: "no-driver" }
  | { kind: "error"; message: string }
  | {
      kind: "ok";
      driver: ApiDriver;
      vehicleLabel: string;
      dateLabel: string;
      cards: DriverOrderCard[];
      loadNote: string | null;
      wave: ApiDispatchWaveDetail | null;
      waveRequestPending: boolean;
      // Mã yêu cầu đợt mới đang chờ (DQ-...), null khi không có.
      waveRequestPendingId: string | null;
    };

export type DriverDetailView =
  | { kind: "login" }
  | { kind: "no-driver" }
  | { kind: "not-found"; id: string }
  | { kind: "no-shipment"; id: string }
  | { kind: "not-own"; id: string }
  | { kind: "error"; message: string }
  | {
      kind: "ok";
      order: ApiOrderDetail;
      shipment: ApiShipment;
      events: ApiDeliveryEvent[];
      products: ApiInventoryItem[];
      driver: ApiDriver;
      vehicleLabel: string;
    };
