// SPDX-License-Identifier: Apache-2.0

import type {
  TicketChannel,
  TicketStatus,
  TicketType,
} from "../../data/cskh";

// Hình API của trả hàng, phân đơn gọi điện và nhật ký cuộc gọi, chỉ lấy
// trường màn Chăm sóc khách hàng dùng. Kiểu ReturnChannelRow trong
// data/cskh.ts là dữ liệu mẫu đóng băng nên không dùng lại ở đây; panel
// hoàn hàng theo kênh đọc API thật, không import RETURN_CHANNELS nữa.
// Đơn/kênh/tồn kho lấy từ app/orders/orders-types.ts (hình đầy đủ của
// API), không định nghĩa lại ở đây.

// Một ticket CSKH từ API: giống dòng TicketRow trong data/cskh.ts nhưng
// giờ cập nhật là ISO (updatedAt) thay vì HH:MM, cộng thêm người tạo và
// thời điểm đóng. Mã đơn là chuỗi tự do, không có khóa ngoại tới đơn.
// Ticket hủy/hoàn đã qua duyệt/từ chối có thêm người quyết, thời điểm
// quyết và lý do quyết (3 trường đều null với ticket luồng cũ và ticket
// đang chờ duyệt).
export interface ApiTicket {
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
  closedAt: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
}

// 4 KPI đầu của màn CSKH, tính từ DB (KPI thứ 5, hoàn/trả chờ xử lý, đã
// nối API thật từ PR #59, không tính ở đây).
export interface ApiTicketKpis {
  newRequests: number;
  inProgress: number;
  waitingCustomer: number;
  closedToday: number;
}

// Lỗi tải ticket: hết phiên thì hiện link đăng nhập lại, lỗi khác thì
// báo tải lại trang. null là tải được. Cùng quy ước như ReturnsError
// của panel hoàn hàng.
export type TicketsError = "unauthorized" | "load-failed";

export type ApiReturnStatus =
  | "Chờ xử lý"
  | "Đã duyệt"
  | "Đã từ chối"
  | "Đã hoàn tiền";

export interface ApiReturn {
  id: string;
  orderId: string;
  status: ApiReturnStatus;
}

// Hoàn hàng của 1 kênh, tính từ API: số đơn của kênh, số trả hàng của
// các đơn đó, tỷ lệ làm tròn phần trăm.
export interface ReturnChannelStat {
  channel: string;
  returns: number;
  orders: number;
  percent: number;
}

// Lỗi tải dữ liệu hoàn hàng: hết phiên thì hiện link đăng nhập lại,
// lỗi khác thì báo tải lại trang. null là tải được.
export type ReturnsError = "unauthorized" | "load-failed";

// Một dòng trong danh sách đơn nên ưu tiên gọi, tính sẵn ở server từ API
// thật (đơn + kênh + tồn kho). ETA tính từ mốc giao hẹn trừ thời điểm tải
// trang, không phải mốc 07:30 như dữ liệu mẫu đóng băng. Chuyển từ màn
// Telesale cũ sang khi gộp 2 màn thành 1 màn Chăm sóc khách hàng.
export interface PriorityRow {
  id: string;
  channel: string;
  customer: string;
  phone: string;
  // Mốc giao hẹn dạng "DD/MM HH:mm" giờ Việt Nam, "-" khi đơn không có.
  deadline: string;
  // Sản phẩm dạng "Tên xN" nối nhau, tên lấy từ tồn kho, SKU khi chưa biết tên.
  product: string;
  // "Quá hạn" khi mốc giao đã qua, "XhYY" khi còn hạn, "-" khi không có mốc.
  eta: string;
  // Số phút còn lại tới mốc giao hẹn, -1 khi đã quá hạn, null khi không có mốc.
  // Dùng để sắp xếp theo ETA (quá hạn lên trước, không có mốc xuống cuối).
  etaMinutes: number | null;
  suggestion: string;
  reason: string;
}

// Thông tin đầy đủ của 1 đơn để hiện trong dòng việc của CSKH: nối từ
// đơn thật (địa chỉ, tin cậy, tổng tiền, trạng thái) với lý do/gợi ý
// tính theo luật ưu tiên gọi. Đơn vào hàng chờ vì lỗi tách hoặc khách
// hạn chế thì lý do là lý do vào hàng chờ, không phải lý do ưu tiên.
export interface CallOrderInfo {
  id: string;
  customer: string;
  phone: string | null;
  // Địa chỉ nối đủ cấp, thiếu thì chuỗi thô khách ghi, không có thì "-".
  address: string;
  addressTrust: number | null;
  total: number;
  // Mốc giao hẹn dạng "DD/MM HH:mm" giờ Việt Nam, "-" khi đơn không có.
  deadline: string;
  // "Quá hạn" khi mốc giao đã qua, "XhYY" khi còn hạn, "-" khi không có mốc.
  eta: string;
  // Số phút còn lại tới mốc giao hẹn, -1 khi đã quá hạn, null khi không
  // có mốc. Chỉ để sắp xếp dòng chờ gọi (quá hạn lên trước).
  etaMinutes: number | null;
  reason: string;
  suggestion: string;
  // Sản phẩm dạng "Tên xN" nối nhau, như cột Sản phẩm của bảng ưu tiên.
  product: string;
  channel: string;
  state: string;
}

export type AssignmentKind = "telesale" | "warehouse";

export type AssignmentStatus =
  | "Chờ xử lý"
  | "Đang xử lý"
  | "Hoàn thành"
  | "Đã hủy";

// Phân đơn: điều phối viên giao 1 đơn cho 1 tài khoản để gọi điện
// (telesale) hoặc để đóng gói (kho). Màn này chỉ hiện và thao tác phân
// đơn gọi điện; phân đơn kho thuộc màn Kho và tồn kho.
export interface ApiAssignment {
  id: string;
  orderId: string;
  kind: AssignmentKind;
  assignedTo: string;
  assignedBy: string;
  status: AssignmentStatus;
  cancelReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CallResult =
  | "Thành công"
  | "Thất bại"
  | "Không nghe máy"
  | "Hẹn gọi lại";

// Điều chỉnh đơn theo kết quả cuộc gọi CSKH (khớp CallOrderAction của
// API). 'none' là không điều chỉnh; 3 action chỉ ghi nhận không đổi đơn,
// 3 action còn lại đổi đơn qua API.
export type CallOrderAction =
  | "none"
  | "confirm-address"
  | "update-address"
  | "cancel-order"
  | "confirm-delivery"
  | "reschedule-delivery"
  | "confirm-cod";

// Nhật ký cuộc gọi: CSKH ghi lại kết quả 1 cuộc gọi cho đơn được phân
// telesale. Ghi xong thì phân đơn đó tự sang "Hoàn thành".
export interface ApiCallLog {
  id: string;
  assignmentId: string;
  orderId: string;
  caller: string;
  result: CallResult;
  durationSeconds: number;
  note: string | null;
  orderAction: CallOrderAction;
  orderActionDetail: string | null;
  // Mã yêu cầu phê duyệt hủy tạo kèm khi CSKH ghi hủy (khác null thì
  // lịch sử hiện "đã gửi yêu cầu chờ duyệt" thay vì "đã hủy đơn").
  cancelApprovalId: string | null;
  createdAt: string;
}

// Kết quả POST /api/call-logs: nhật ký đã lưu kèm điều chỉnh đã áp dụng
// lên đơn (null khi không điều chỉnh) và yêu cầu hủy đã tạo (null khi
// hủy trực tiếp hoặc action khác).
export interface CreateCallLogResponse {
  log: ApiCallLog;
  orderAdjustment: {
    action: CallOrderAction;
    detail: string | null;
  } | null;
  cancelApproval: { id: string } | null;
}

// Lựa chọn "Điều chỉnh đơn" trong form ghi kết quả gọi.
export const CALL_ORDER_ACTIONS: readonly {
  value: CallOrderAction;
  label: string;
}[] = [
  { value: "none", label: "Không điều chỉnh" },
  { value: "confirm-address", label: "Khách xác nhận địa chỉ đúng" },
  { value: "update-address", label: "Khách cho địa chỉ mới" },
  { value: "cancel-order", label: "Khách hủy đơn" },
  { value: "confirm-delivery", label: "Khách xác nhận nhận hàng đúng hẹn" },
  { value: "reschedule-delivery", label: "Khách hẹn giờ giao khác" },
  { value: "confirm-cod", label: "Khách xác nhận COD" },
];

// Câu hiện điều chỉnh đã áp dụng, dùng chung cho form ghi kết quả và lịch
// sử liên hệ. detail là địa chỉ thô mới / lý do hủy / mốc giao mới ISO.
// cancelApprovalId khác null khi CSKH ghi hủy tạo yêu cầu chờ duyệt thay
// vì hủy trực tiếp: hiện rõ là đã gửi yêu cầu, không hiện "Đã hủy đơn".
export function callOrderActionText(
  action: CallOrderAction,
  detail: string | null,
  cancelApprovalId: string | null = null,
): string | null {
  switch (action) {
    case "none":
      return null;
    case "confirm-address":
      return "Đã ghi nhận xác minh địa chỉ";
    case "update-address":
      return `Đã đổi địa chỉ mới: ${detail ?? ""} (đơn về Chờ tách để tách lại)`;
    case "cancel-order":
      if (cancelApprovalId !== null) {
        return `Đã gửi yêu cầu hủy ${cancelApprovalId} chờ duyệt.`;
      }
      return `Đã hủy đơn${detail ? `: ${detail}` : ""}`;
    case "confirm-delivery":
      return "Đã ghi nhận khách xác nhận nhận hàng đúng hẹn";
    case "reschedule-delivery": {
      // Mốc giao mới dạng ISO: hiện dạng "DD/MM HH:mm" giờ Việt Nam.
      const date = detail === null ? null : new Date(detail);
      if (date === null || Number.isNaN(date.getTime())) {
        return "Đã hẹn lại giờ giao";
      }
      const parts = new Intl.DateTimeFormat("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).formatToParts(date);
      const get = (type: Intl.DateTimeFormatPartTypes) =>
        parts.find((part) => part.type === type)?.value ?? "";
      return `Đã hẹn lại giờ giao: ${get("day")}/${get("month")} ${get("hour")}:${get("minute")}`;
    }
    case "confirm-cod":
      return "Đã ghi nhận khách xác nhận COD";
  }
}

// Cuộc gọi tiếp theo do AI gợi ý (POST /ai-assignments/telesale/next):
// phân đơn đã tạo cho chính người gọi (null khi hết đơn ưu tiên), kèm
// thông tin đơn + lý do ưu tiên + ETA để hiện thẻ "Cuộc gọi tiếp theo".
export interface ApiNextCallOrder {
  orderId: string;
  customer: string;
  phone: string | null;
  deadline: string | null;
  total: number;
  addressTrust: number | null;
  reason: string;
  suggestion: string;
  eta: string;
  etaMinutes: number | null;
}

export interface ApiNextCall {
  assignment: ApiAssignment | null;
  order: ApiNextCallOrder | null;
  reason: string;
  existing: boolean;
}

// Đơn lỗi tách đã chuyển sang hàng chờ CSKH (routedToCskhAt khác null),
// chờ Điều phối viên chia tay cho nhân viên CSKH cụ thể ở tab Phân chia
// đơn. Chỉ lấy trường mục này dùng, không lấy toàn bộ đơn. reason là lý
// do đơn vào hàng chờ: ghi chú hạn chế (khách, tỷ lệ) khi đơn của khách
// đang bị hạn chế, "Lỗi phân tách" khi đơn lỗi tách.
export interface RoutedOrder {
  id: string;
  customer: string;
  phone: string | null;
  routedToCskhAt: string;
  reason: string | null;
}

// Lỗi tải dữ liệu cuộc gọi: hết phiên thì hiện link đăng nhập lại, lỗi
// khác thì báo tải lại trang. null là tải được. Cùng quy ước như
// ReturnsError của panel hoàn hàng.
export type CallsError = "unauthorized" | "load-failed";

// Thống kê cuộc gọi 1 ngày, tính sẵn ở server từ nhật ký cuộc gọi thật
// (khớp CallStats của API): số liệu cả ngày + từng nhân viên CSKH.
export interface CallStatsBucket {
  total: number;
  success: number;
  failed: number;
  noAnswer: number;
  callback: number;
  avgDurationSeconds: number;
}

export interface CallStatsAgentRow extends CallStatsBucket {
  caller: string;
}

export interface ApiCallStats {
  date: string;
  day: CallStatsBucket;
  byAgent: CallStatsAgentRow[];
}

// Lỗi tải thống kê cuộc gọi: cùng quy ước như CallsError.
export type CallStatsError = "unauthorized" | "load-failed";

// Trạng thái nhận cuộc gọi của nhân viên CSKH (khớp API
// /cskh-agent-status): sẵn sàng nhận cuộc mới, đang gọi, tạm dừng.
export type CskhAgentStatusValue = "Sẵn sàng" | "Đang gọi" | "Tạm dừng";

export interface CskhAgentStatus {
  username: string;
  status: CskhAgentStatusValue;
}

// Tài khoản CSKH demo để điều phối viên chọn khi chia đơn gọi điện.
// demo.cskh-2/3/4 là tài khoản dự kiến tạo thêm trên Keycloak, lúc mới
// triển khai có thể chưa có trên máy demo; chọn tài khoản chưa tạo thì
// API vẫn tạo phân đơn vì API không kiểm tra tài khoản có thật không.
export const DEMO_CSKH_ACCOUNTS: readonly string[] = [
  "demo.customer-service",
  "demo.cskh-2",
  "demo.cskh-3",
  "demo.cskh-4",
];
