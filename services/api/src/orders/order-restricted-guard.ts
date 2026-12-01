// SPDX-License-Identifier: Apache-2.0

// Cổng kiểm tra khách hạn chế cực đoan khi tạo đơn. Phía đơn chỉ cần biết
// khách (nối theo SĐT) có đang bị chặn tạo đơn mới không, không cần biết
// cờ hạn chế lưu ở đâu hay tỷ lệ tính thế nào. Nhờ vậy OrdersService
// không phụ thuộc RestrictedFlagsService: cổng do phía hạn chế cài đặt
// (RestrictedGuardAdapter, đọc qua các kho), phía đơn chỉ tiêm theo token
// và dùng tùy chọn. Khi cổng không có (service dựng bằng tay trong kiểm
// thử, không qua mô-đun) thì bỏ qua kiểm tra, vì không có mô-đun hạn chế
// thì cũng không có cờ nào để chặn.
export const ORDER_RESTRICTED_GUARD = 'ORDER_RESTRICTED_GUARD';

export interface RestrictedCreateCheck {
  blocked: boolean;
  // Lý do chặn bằng tiếng Việt, ghi rõ số liệu; chỉ có khi blocked.
  message?: string;
}

export interface OrderRestrictedGuard {
  checkCreate(phone: string | null): Promise<RestrictedCreateCheck>;
}
