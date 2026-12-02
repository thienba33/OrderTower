// SPDX-License-Identifier: Apache-2.0

// Trạng thái xử lý của 1 ticket CSKH. Luồng cũ chỉ đi xuôi 1 bước mỗi
// lần: "Mới" -> "Đang xử lý" -> "Chờ khách" -> "Đã đóng", không nhảy
// cóc, không quay lại trạng thái trước. Luồng duyệt (ticket hủy/hoàn):
// "Chờ duyệt" -> "Đã duyệt" -> "Đã đóng" (đã áp xong), hoặc "Từ chối"
// (terminal, kèm lý do). Ticket luồng duyệt không đi qua đổi trạng thái
// thường (xem TicketsService.changeStatus).
export type TicketStatus =
  | 'Mới'
  | 'Đang xử lý'
  | 'Chờ khách'
  | 'Đã đóng'
  | 'Chờ duyệt'
  | 'Đã duyệt'
  | 'Từ chối';

// Trạng thái của luồng cũ (đổi trạng thái thường qua changeStatus).
// Luồng duyệt dùng 'Chờ duyệt' | 'Đã duyệt' | 'Từ chối' và không qua
// changeStatus.
export type LegacyTicketStatus = 'Mới' | 'Đang xử lý' | 'Chờ khách';

// Loại yêu cầu của ticket. 5 loại đầu lấy nguyên từ dữ liệu mẫu đóng
// băng (apps/web/data/cskh.ts, ngày 07/12/2026); 'Hủy đơn' thêm cho
// hàng chờ duyệt ticket (chỉ hủy và hoàn mới vào hàng chờ duyệt).
export type TicketType =
  | 'Giao trễ'
  | 'Hoàn hàng'
  | 'Đổi địa chỉ'
  | 'Xác nhận COD'
  | 'Hỏi sản phẩm'
  | 'Hủy đơn';

// Chỉ 2 loại này vào hàng chờ duyệt: ticket hủy/hoàn đơn cần Quản lý
// hoặc Quản trị viên duyệt rồi tự áp lên đơn. Các loại còn lại vẫn đi
// luồng cũ (Mới -> Đang xử lý -> Chờ khách -> Đã đóng).
export const APPROVAL_TICKET_TYPES: readonly TicketType[] = [
  'Hủy đơn',
  'Hoàn hàng',
];

export function isApprovalTicketType(type: TicketType): boolean {
  return (APPROVAL_TICKET_TYPES as readonly string[]).includes(type);
}

// Kênh khách gửi yêu cầu, lấy nguyên từ dữ liệu mẫu đóng băng.
export type TicketChannel = 'Điện thoại' | 'Chat' | 'Web';

// Một ticket CSKH: 1 yêu cầu của khách gắn với 1 mã đơn. Mã đơn là chuỗi
// tự do, KHÔNG có khóa ngoại tới bảng orders: 14 dòng mẫu tham chiếu
// DH-1015 đến DH-1058, không tồn tại trong seed đơn (DH-1001..DH-1008
// và LS-1001..LS-1112), xem README và bản dự thảo mốc 3. 2 dòng mẫu
// hàng chờ duyệt (YC-032, YC-033) thì gắn đơn thật (DH-1001, LS-1016)
// để demo được luồng duyệt/áp.
export interface Ticket {
  id: string;
  customer: string;
  orderId: string;
  type: TicketType;
  channel: TicketChannel;
  content: string;
  status: TicketStatus;
  handler: string;
  needsCall: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  // Thời điểm đóng ticket, chỉ có khi trạng thái là "Đã đóng". KPI "Đã
  // đóng hôm nay" đếm theo trường này, không đếm theo số dòng "Đã đóng".
  closedAt: string | null;
  // Người quyết định duyệt/từ chối ở hàng chờ duyệt, thời điểm quyết và
  // lý do quyết. Chỉ có ở ticket hủy/hoàn đã qua duyệt/từ chối; ticket
  // luồng cũ và ticket đang chờ duyệt thì 3 trường đều null.
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
}

export interface CreateTicketInput {
  customer: string;
  orderId: string;
  type: TicketType;
  channel: TicketChannel;
  content: string;
  // Ghi chú cần gọi lại lúc tạo mới: true thì ticket vào nhóm "chưa gọi
  // lại" dù loại không phải "Giao trễ". Không gửi thì needsCall mặc định
  // theo loại (xem TicketsService).
  needsCall?: boolean;
}

export interface ChangeTicketStatusInput {
  status: TicketStatus;
}

// Lý do quyết định duyệt/từ chối ở hàng chờ duyệt: duyệt thì không bắt
// buộc, từ chối thì bắt buộc (xem TicketsService).
export interface DecideTicketInput {
  reason?: string;
}

// 4 KPI đầu của màn CSKH, tính từ DB (KPI thứ 5, hoàn/trả chờ xử lý, đã
// nối API thật từ PR #59, không tính ở đây).
export interface TicketKpis {
  // Số ticket đang ở trạng thái "Mới".
  newRequests: number;
  // Số ticket đang ở trạng thái "Đang xử lý".
  inProgress: number;
  // Số ticket đang ở trạng thái "Chờ khách".
  waitingCustomer: number;
  // Số ticket đóng trong ngày hiện tại (theo giờ Việt Nam), không phải số
  // dòng đang ở trạng thái "Đã đóng".
  closedToday: number;
}

// Một dòng trong tệp seed tickets.seed.json: giữ nguyên từng giá trị của
// dữ liệu mẫu đóng băng. Trường updated là giờ cập nhật dạng HH:MM trong
// ngày 07/12/2026, lúc seed chuyển thành createdAt/updatedAt ISO.
export interface TicketSeedItem {
  id: string;
  customer: string;
  orderId: string;
  type: TicketType;
  channel: TicketChannel;
  content: string;
  status: TicketStatus;
  handler: string;
  updated: string;
  needsCall: boolean;
}

// Lối ra vào kho ticket. Hiện có bản bộ nhớ; bản Postgres lưu bền qua
// cùng interface này, service phía trên không đổi. Mọi phương thức đều bất
// đồng bộ vì kho Postgres cần chờ truy vấn.
export interface TicketStore {
  save(ticket: Ticket): Promise<void>;
  findById(id: string): Promise<Ticket | null>;
  list(): Promise<Ticket[]>;
}
