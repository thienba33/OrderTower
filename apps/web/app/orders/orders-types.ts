// SPDX-License-Identifier: Apache-2.0

// Hình API của đơn/kênh/tồn kho, chỉ lấy trường màn Đơn hàng dùng.
// Kiểu Order trong data/orders.ts là dữ liệu mẫu đóng băng nên không dùng
// lại ở đây; trang danh sách đọc API thật, không import ORDERS nữa.

export interface ApiOrderItem {
  sku: string;
  quantity: number;
}

export type ApiAddressLevel = "Tin cậy cao" | "Cần lưu ý" | "Rủi ro cao";

export interface ApiOrder {
  id: string;
  customer: string;
  phone: string | null;
  items: ApiOrderItem[];
  total: number;
  deadline: string | null;
  channelId: string | null;
  // Khách hàng nhận đơn, null khi đơn không ghi khách. Màn Danh sách
  // hạn chế hiện mã khách này khi có, còn không thì tên khách.
  customerId: string | null;
  addressTrust: number | null;
  addressLevel: ApiAddressLevel | null;
  // Địa chỉ đơn: API /orders trả đủ trường này (địa chỉ đã tách hoặc
  // chuỗi thô lúc tạo đơn); màn Danh sách không dùng nên trước đây kiểu
  // này không khai. Màn CSKH nối địa chỉ đầy đủ vào dòng việc, và đọc
  // splitError để biết đơn đang lỗi phân tách (ứng viên gọi).
  address?: {
    province?: string;
    district?: string;
    ward?: string;
    street?: string;
    raw?: string;
    splitError?: { code: string; message: string } | null;
  };
  // Thời điểm đơn lỗi tách được chuyển sang hàng chờ CSKH, null khi
  // chưa chuyển (API Order.routedToCskhAt).
  routedToCskhAt: string | null;
  state: string;
  createdAt: string;
}

export interface ApiChannel {
  id: string;
  name: string;
}

export interface ApiInventoryItem {
  sku: string;
  name: string;
  unit: string;
  unitPrice: number | null;
}
