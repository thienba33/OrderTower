// SPDX-License-Identifier: Apache-2.0
// Địa chỉ công khai chỉ giữ phần hành chính (tỉnh/quận/phường); số nhà,
// tên đường và chuỗi thô bị ẩn để giảm lộ PII.
export interface PublicTrackingAddress {
  province?: string;
  district?: string;
  ward?: string;
}

// 1 dòng hàng trả cho khách vãng lai: mã SKU, số lượng, tên sản phẩm và
// đơn giá tra từ kho; tên và đơn giá null khi SKU không có trong kho
// hoặc chưa có giá, không bao giờ tự đặt tên hay tự đặt giá.
export interface PublicTrackingOrderItem {
  sku: string;
  quantity: number;
  name: string | null;
  unitPrice: number | null;
}

// Phần đơn trả cho khách vãng lai: chỉ những gì màn Theo dõi đơn hàng cần
// để vẽ tiến trình, hàng hóa và giao hàng. Không bao giờ mang SĐT, tên
// khách, mã khách, khóa idempotency hay id workflow. Địa chỉ chỉ còn phần
// hành chính, không có số nhà/tên đường/chuỗi thô; mức tin cậy địa chỉ
// cũng không trả vì đó là đánh giá nội bộ.
export interface PublicTrackingOrder {
  id: string;
  state: string;
  items: PublicTrackingOrderItem[];
  total: number;
  deadline: string | null;
  createdAt: string;
  channelId: string | null;
  address: PublicTrackingAddress | null;
}

// 1 mốc trạng thái của đơn: trạng thái mới và thời điểm chuyển tới đó.
export interface PublicTrackingTimelineEntry {
  state: string;
  at: string;
}

// Shipment mới nhất của đơn: chỉ trạng thái và mã shipment. Không trả tên
// tài xế, biển số xe hay người ghi nhật ký giao hàng ra màn công khai.
export interface PublicTrackingShipment {
  id: string;
  state: string;
}

// 1 sự kiện trong nhật ký giao hàng, chỉ loại, ghi chú và thời điểm; tên
// người ghi và vai không trả ra ngoài.
export interface PublicTrackingDeliveryEvent {
  type: string;
  note: string | null;
  createdAt: string;
}

export interface PublicTrackingResult {
  order: PublicTrackingOrder;
  timeline: PublicTrackingTimelineEntry[];
  shipment: PublicTrackingShipment | null;
  deliveryEvents: PublicTrackingDeliveryEvent[];
  proofPhotoKey: string | null;
}
