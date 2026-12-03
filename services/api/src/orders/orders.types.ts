// SPDX-License-Identifier: Apache-2.0
import type {
  AddressInput,
  AddressLevel,
} from '../address/address.types';
import type { Queryable } from '../db/db.types';

export interface OrderItem {
  sku: string;
  quantity: number;
}

export interface OrderHistoryEntry {
  from: string | null;
  to: string;
  by: string;
  role: string;
  at: string;
  reason?: string;
  // Tham chiếu nguồn ghi lịch sử (vd. assistant-draft:<id>) để idempotency.
  sourceRef?: string;
  // Hướng xử lý ghi khi đóng đơn (chuyển sang Hoàn).
  handling?: string;
}

export interface Order {
  id: string;
  idempotencyKey: string;
  customer: string;
  // Số điện thoại liên hệ giao hàng lúc đặt đơn, null khi đơn không ghi.
  // Chỉ là thông tin liên hệ, không kiểm tra định dạng (theo tiền lệ phone
  // của Customer).
  phone: string | null;
  items: OrderItem[];
  // Tổng tiền đơn (VND, số nguyên không âm), LUÔN do server tính từ giá
  // từng SKU trong kho: tổng (unitPrice ?? 0) * quantity. Client không gửi
  // trường này; SKU chưa có giá đóng góp 0.
  total: number;
  // Mốc giao hẹn, chuỗi ISO-8601, null khi đơn không ghi. Lưu dạng ISO đã
  // chuẩn hóa lúc tạo/sửa; không kiểm tra trong quá khứ.
  deadline: string | null;
  // Kênh nguồn đơn, null khi đơn không ghi kênh. Kênh phải có thật và
  // đang hoạt động thì đơn mới nhận, kiểm tra ở service.
  channelId: string | null;
  // Khách hàng nhận đơn, null khi đơn không ghi khách. Khách phải có thật
  // thì đơn mới nhận, kiểm tra ở service.
  customerId: string | null;
  address?: AddressInput;
  // Mức tin cậy địa chỉ tính lúc tạo đơn, null khi đơn không có địa chỉ.
  addressTrust: number | null;
  addressLevel: AddressLevel | null;
  // Tọa độ giao hàng (kinh độ/vĩ độ, độ thập phân), lấy 1 lần bằng
  // Nominatim lúc tách/xác nhận địa chỉ rồi lưu lại (xem GeocodeService
  // và OrdersService.update); null khi chưa geocode được. Màn tài xế
  // chỉ đọc 2 cột này, không geocode lại. Không bao giờ chấm bừa: đơn
  // null tọa độ thì không lên bản đồ.
  addressLatitude: number | null;
  addressLongitude: number | null;
  // Thời điểm đơn lỗi tách được chuyển sang hàng chờ CSKH (ISO), null khi
  // chưa chuyển. Chỉ là cờ ghi nhận, không đổi trạng thái/tin cậy/lỗi.
  routedToCskhAt: string | null;
  // Đơn đã giữ hàng từ lúc tạo hay chưa. true = hàng của đơn đang nằm
  // trong reserved của kho (từ lúc tạo), lúc đóng gói chỉ chuyển giữ
  // thành xuất kho chứ không giữ trùng; false/vắng = đơn cũ tạo trước
  // khi có giữ lúc tạo, lúc đóng gói chỉ trừ stock. Hủy đơn chỉ trả
  // hàng khi cờ này true.
  stockReserved?: boolean;
  // Id của workflow instance quản lý trạng thái của đơn.
  workflowInstanceId: string;
  state: string;
  history: OrderHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

// Lối ra vào kho đơn. Hiện có bản bộ nhớ; bản Postgres lưu bền qua cùng
// interface này, service phía trên không đổi. Mọi phương thức đều bất đồng bộ
// vì kho Postgres cần chờ truy vấn.
export interface OrderStore {
  // client dùng để ghi/đọc trong transaction của service; không truyền thì
  // store tự mở giao dịch riêng. forUpdate khóa hàng order khi chuyển trạng
  // thái để hai request đồng thời không cùng thắng.
  save(order: Order, client?: Queryable): Promise<void>;
  findById(
    id: string,
    client?: Queryable,
    forUpdate?: boolean,
  ): Promise<Order | null>;
  findByIdempotencyKey(key: string): Promise<Order | null>;
  list(): Promise<Order[]>;
}

export interface CreateOrderInput {
  idempotencyKey: string;
  customer: string;
  // Số điện thoại liên hệ giao hàng, vắng thì null; chuỗi rỗng/toàn
  // khoảng trắng cũng về null.
  phone?: string;
  items: OrderItem[];
  // Kênh nguồn đơn, bắt buộc: đơn mới luôn phải có kênh.
  channelId: string;
  customerId?: string;
  address?: AddressInput;
  // Mốc giao hẹn, chuỗi Date.parse được; chuỗi rỗng về null, không parse
  // được thì 400.
  deadline?: string;
}

// Một mục trong tệp seed đơn mẫu (orders.seed.json). Đơn được tạo qua
// đường dịch vụ thật (create rồi transition hợp lệ) tới trạng thái đích;
// trạng thái đích chỉ nhận 5 trạng thái đầu của luồng, không seed đơn
// Đang giao/Đã giao vì cần shipment.
export interface OrderSeedItem {
  idempotencyKey: string;
  customer: string;
  phone?: string;
  items: OrderItem[];
  // Kênh bắt buộc: đơn tạo qua API cũng bắt buộc channelId nên seed
  // không có đơn chưa có kênh.
  channelId: string;
  address?: AddressInput;
  deadline?: string;
  targetState:
    | 'Mới tạo'
    | 'Đã kiểm tra'
    | 'Chờ kho'
    | 'Đang đóng gói'
    | 'Chờ điều xe';
}

// Người gọi lấy từ token Keycloak, không nằm trong body.
export interface TransitionOrderInput {
  to: string;
  reason?: string;
  // Tham chiếu nguồn (vd. assistant-draft:<id>) để chống áp dụng 2 lần.
  sourceRef?: string;
  // Hướng xử lý, bắt buộc khi guard của chuyển nhắc tới hướng xử lý.
  handling?: string;
  // Id trả hàng đã duyệt, thay cho hướng xử lý tự gõ khi đóng đơn.
  returnId?: string;
}

export interface UpdateOrderInput {
  customer?: string;
  // Gửi null thì gỡ số điện thoại khỏi đơn.
  phone?: string | null;
  items?: OrderItem[];
  // Đổi kênh: phải là kênh thật và đang hoạt động; gửi null thì 400 vì
  // không được gỡ kênh khỏi đơn.
  channelId?: string;
  customerId?: string | null;
  address?: AddressInput;
  // Gửi null thì gỡ mốc giao hẹn khỏi đơn; chuỗi phải Date.parse được.
  deadline?: string | null;
  reason?: string;
  // Id phê duyệt đã duyệt, bắt buộc khi sửa đơn đã đóng (thay chuỗi
  // approvedBy tự gõ trước đây).
  approvalId?: string;
}
