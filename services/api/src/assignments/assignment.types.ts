// SPDX-License-Identifier: Apache-2.0

import type { Approval } from '../approvals/approval.types';

// Loại phân đơn: gọi điện chăm sóc khách (telesale) hoặc đóng gói ở kho.
export type AssignmentKind = 'telesale' | 'warehouse';

// Trạng thái xử lý của 1 phân đơn. Chỉ 2 trạng thái đầu là đang hoạt
// động: đơn đã có phân đơn ở 1 trong 2 trạng thái này (theo từng loại)
// thì không tạo thêm phân đơn cùng loại cho đơn đó.
export type AssignmentStatus =
  | 'Chờ xử lý'
  | 'Đang xử lý'
  | 'Hoàn thành'
  | 'Đã hủy';

// Một phân đơn: điều phối viên giao 1 đơn cho 1 tài khoản (tên đăng nhập
// Keycloak) để gọi điện (telesale) hoặc để đóng gói (kho). Người nhận ghi
// nhận bằng bắt đầu xử lý; phân đơn kho hoàn thành bằng nút hoàn thành,
// phân đơn telesale hoàn thành bằng cách ghi nhật ký cuộc gọi.
export interface Assignment {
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

export interface CreateAssignmentInput {
  orderId: string;
  kind: AssignmentKind;
  assignedTo: string;
}

export interface CancelAssignmentInput {
  reason: string;
}

// Lối ra vào kho phân đơn. Hiện có bản bộ nhớ; bản Postgres lưu bền qua
// cùng interface này, service phía trên không đổi. Mọi phương thức đều bất
// đồng bộ vì kho Postgres cần chờ truy vấn.
export interface AssignmentStore {
  save(assignment: Assignment): Promise<void>;
  findById(id: string): Promise<Assignment | null>;
  findByOrderIdAndKind(
    orderId: string,
    kind: AssignmentKind,
  ): Promise<Assignment[]>;
  list(): Promise<Assignment[]>;
}

// Kết quả 1 cuộc gọi: thành công, thất bại, khách không nghe máy, hoặc
// hẹn gọi lại (ghi nhận xong nhưng chưa xong việc: đơn ở lại Chờ chia).
// Không có kết quả dở dang khác, vì cuộc gọi chỉ ghi nhận khi đã gọi xong.
export type CallResult =
  | 'Thành công'
  | 'Thất bại'
  | 'Không nghe máy'
  | 'Hẹn gọi lại';

// Một nhật ký cuộc gọi: nhân viên CSKH ghi lại kết quả gọi cho đơn được
// phân. Ghi nhật ký xong thì phân đơn telesale đó tự sang "Hoàn thành".
// Điều chỉnh đơn theo kết quả gọi: 'none' là không điều chỉnh (hành vi
// cũ). 3 action chỉ ghi nhận (confirm-address, confirm-delivery,
// confirm-cod) không đổi gì trên đơn; 3 action còn lại đổi đơn qua đường
// có sẵn của OrdersService (update/transition), không tự sửa DB.
export type CallOrderAction =
  | 'none'
  | 'confirm-address'
  | 'update-address'
  | 'cancel-order'
  | 'confirm-delivery'
  | 'reschedule-delivery'
  | 'confirm-cod';

export interface CallLog {
  id: string;
  assignmentId: string;
  orderId: string;
  caller: string;
  result: CallResult;
  durationSeconds: number;
  note: string | null;
  // Điều chỉnh đơn theo kết quả gọi: 'none' khi không điều chỉnh.
  orderAction: CallOrderAction;
  // Chi tiết điều chỉnh: địa chỉ thô mới (update-address), lý do hủy
  // (cancel-order), mốc giao mới dạng ISO (reschedule-delivery); null
  // với các action còn lại.
  orderActionDetail: string | null;
  // Mã yêu cầu phê duyệt hủy đơn tạo kèm khi cancel-order do CSKH
  // không có vai Điều phối viên ghi (đơn chưa hủy, chỉ chờ duyệt):
  // null khi hủy trực tiếp hoặc action khác. Lịch sử liên hệ đọc
  // trường này để hiện "đã gửi yêu cầu chờ duyệt" thay vì "đã hủy
  // đơn" sau khi tải lại trang.
  cancelApprovalId: string | null;
  createdAt: string;
}

export interface CreateCallLogInput {
  assignmentId: string;
  result: CallResult;
  durationSeconds: number;
  note?: string;
  orderAction?: CallOrderAction;
  orderActionDetail?: string | null;
}

// Kết quả ghi nhật ký cuộc gọi: nhật ký đã lưu kèm điều chỉnh đã áp dụng
// lên đơn (null khi không điều chỉnh), để web hiện được điều chỉnh.
// cancelApproval là yêu cầu phê duyệt hủy đơn tạo kèm khi CSKH (không có
// vai Điều phối viên) ghi hủy: null khi hủy trực tiếp hoặc action khác.
export interface CreateCallLogResult {
  log: CallLog;
  orderAdjustment: {
    action: CallOrderAction;
    detail: string | null;
  } | null;
  cancelApproval: Approval | null;
}

// Lối ra vào kho nhật ký cuộc gọi, cùng cách tổ chức như AssignmentStore.
export interface CallLogStore {
  save(log: CallLog): Promise<void>;
  findById(id: string): Promise<CallLog | null>;
  findByAssignmentId(assignmentId: string): Promise<CallLog[]>;
  list(): Promise<CallLog[]>;
}
