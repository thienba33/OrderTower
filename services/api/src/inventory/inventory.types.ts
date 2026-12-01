// SPDX-License-Identifier: Apache-2.0

export interface InventorySeedItem {
  sku: string;
  name: string;
  unit: string;
  stock: number;
  // Đơn giá bán (VND). Vắng hoặc null nghĩa là SKU chưa biết giá: đơn có
  // SKU này đóng góp 0 vào tổng tiền.
  unitPrice?: number | null;
}

export interface InventoryItem {
  sku: string;
  name: string;
  unit: string;
  // Đơn giá bán (VND), null khi SKU chưa biết giá.
  unitPrice: number | null;
  // Số lượng khả dụng (chưa giữ cho đơn nào).
  stock: number;
  // Số lượng đã giữ cho các đơn đang đi qua luồng.
  reserved: number;
}

export interface StockShortage {
  sku: string;
  needed: number;
  // null khi SKU không có trong kho.
  available: number | null;
  reason: string;
}

export interface StockCheck {
  sufficient: boolean;
  lacking: StockShortage[];
}

// Đầu vào khi nhập thêm hàng vào kho: số lượng phải là số nguyên dương.
// reason ghi lý do nhập (ví dụ theo đề xuất BI DX-1001), để audit ghi lại.
export interface RestockInput {
  quantity: number;
  reason?: string;
}

// Đầu vào khi tạo sản phẩm mới trong kho: mã SKU duy nhất, tên và đơn vị
// bắt buộc; đơn giá vắng hoặc null nghĩa là SKU chưa biết giá; tồn đầu kỳ
// là số nguyên không âm, sản phẩm mới chưa giữ hàng cho đơn nào.
export interface CreateInventoryInput {
  sku: string;
  name: string;
  unit: string;
  unitPrice?: number | null;
  stock: number;
}

// Đầu vào khi sửa đơn giá của 1 SKU: đơn giá mới là số nguyên không âm,
// null nghĩa là xóa giá về "chưa biết giá".
export interface UpdatePriceInput {
  unitPrice: number | null;
}
