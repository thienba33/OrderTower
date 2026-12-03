// SPDX-License-Identifier: Apache-2.0

// Tên vai nghiệp vụ dùng xuyên suốt API. Tên phải khớp chính xác với
// KEYCLOAK_ROLE_TO_DEFINITION_ROLE trong roles.ts và dữ liệu seed.
export const BUSINESS_ROLE = {
  ADMIN: 'Quản trị viên',
  MANAGER: 'Quản lý',
  DISPATCHER: 'Điều phối viên',
  WAREHOUSE: 'Nhân viên kho',
  CUSTOMER_SERVICE: 'Nhân viên chăm sóc khách hàng',
  DRIVER: 'Tài xế',
  CUSTOMER: 'Khách hàng mô phỏng',
} as const;

export type BusinessRole = (typeof BUSINESS_ROLE)[keyof typeof BUSINESS_ROLE];

const {
  ADMIN,
  MANAGER,
  DISPATCHER,
  WAREHOUSE,
  CUSTOMER_SERVICE,
  DRIVER,
  CUSTOMER,
} = BUSINESS_ROLE;

// Toàn bộ vai nội bộ (không gồm khách hàng mô phỏng). Dùng cho các endpoint
// đọc dữ liệu vận hành chung như đơn, kho, kênh, xe, tài xế.
export const INTERNAL_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
  DISPATCHER,
  WAREHOUSE,
  CUSTOMER_SERVICE,
  DRIVER,
];

// Vai được xem danh sách/chi tiết đơn hàng. Tài xế chỉ xem đơn được giao
// qua kiểm tra shipment riêng, không dùng danh sách đơn chung.
export const ORDER_VIEW_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
  DISPATCHER,
  WAREHOUSE,
  CUSTOMER_SERVICE,
];

// Vai được tạo/sửa đơn. Workflow vẫn kiểm tra vai ở từng bước chuyển.
export const ORDER_WRITE_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
  DISPATCHER,
  CUSTOMER_SERVICE,
];

// Huỷ đơn là chuyển trạng thái theo order-flow; định nghĩa hiện tại chỉ cho
// Điều phối viên huỷ ở "Mới tạo"/"Đã kiểm tra". Dùng cho draft AI Phase 2.
export const ORDER_CANCEL_ROLES: readonly string[] = [DISPATCHER];

// Vai được gọi AI chuẩn hóa địa chỉ (suggest + duyệt đề xuất): đúng các
// vai mở được màn phân tách địa chỉ ở web (apps/web/lib/roles.ts).
// Quản trị viên thấy mọi màn; điều phối viên và CSKH là 2 vai làm việc
// với địa chỉ; quản lý KHÔNG mở được màn này nên không có trong danh sách.
export const ADDRESS_SPLIT_ROLES: readonly string[] = [
  ADMIN,
  DISPATCHER,
  CUSTOMER_SERVICE,
];

// Vai có thể gọi endpoint chuyển trạng thái đơn trực tiếp. Service workflow
// vẫn kiểm tra đúng vai của từng chuyển; đây chỉ là lớp chặn thô.
export const ORDER_TRANSITION_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
  DISPATCHER,
  WAREHOUSE,
  DRIVER,
];

export const SHIPMENT_READ_ROLES: readonly string[] = INTERNAL_ROLES;

export const SHIPMENT_WRITE_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
  DISPATCHER,
  DRIVER,
];

export const DELIVERY_EVENT_READ_ROLES: readonly string[] = INTERNAL_ROLES;

export const DELIVERY_EVENT_WRITE_ROLES: readonly string[] = [
  ADMIN,
  DISPATCHER,
  DRIVER,
];

export const ASSIGNMENT_READ_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
  DISPATCHER,
  WAREHOUSE,
  CUSTOMER_SERVICE,
];

export const ASSIGNMENT_WRITE_ROLES: readonly string[] = [
  ADMIN,
  DISPATCHER,
  WAREHOUSE,
  CUSTOMER_SERVICE,
];

export const CALL_LOG_READ_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
  DISPATCHER,
  CUSTOMER_SERVICE,
];

export const CALL_LOG_WRITE_ROLES: readonly string[] = [CUSTOMER_SERVICE];

export const RETURN_READ_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
  DISPATCHER,
  WAREHOUSE,
  CUSTOMER_SERVICE,
];

export const RETURN_WRITE_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
  DISPATCHER,
  CUSTOMER_SERVICE,
];

export const INVENTORY_READ_ROLES: readonly string[] = INTERNAL_ROLES;

// Vai được ghi tồn kho: nhập thêm hàng, tạo sản phẩm, sửa đơn giá, và
// đề xuất nhập hàng qua trợ lý. Chỉ quản lý và quản trị viên; nhân viên
// kho chỉ đóng gói đơn được phân công, không ghi tồn kho. Điều phối viên
// và CSKH xem được màn kho nhưng không được ghi.
export const INVENTORY_WRITE_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
];

export const CHANNEL_READ_ROLES: readonly string[] = INTERNAL_ROLES;

export const CUSTOMER_READ_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
  DISPATCHER,
  CUSTOMER_SERVICE,
];

export const VEHICLE_READ_ROLES: readonly string[] = INTERNAL_ROLES;

export const VEHICLE_WRITE_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
  DISPATCHER,
];

export const DRIVER_READ_ROLES: readonly string[] = INTERNAL_ROLES;

export const DRIVER_WRITE_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
  DISPATCHER,
];

// Audit là dữ liệu nội bộ; tài xế không cần đọc audit, verify chỉ
// quản lý/admin. Các vai văn phòng còn lại đọc được để xem lịch sử đơn.
export const AUDIT_READ_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
  DISPATCHER,
  WAREHOUSE,
  CUSTOMER_SERVICE,
];
export const AUDIT_VERIFY_ROLES: readonly string[] = [ADMIN, MANAGER];

export const BI_READ_ROLES: readonly string[] = [ADMIN, MANAGER];

export const RESTRICTED_FLAG_READ_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
  CUSTOMER_SERVICE,
];

export const TICKET_READ_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
  DISPATCHER,
  CUSTOMER_SERVICE,
];

export const APPROVAL_READ_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
  DISPATCHER,
];

export const WORKFLOW_READ_ROLES: readonly string[] = INTERNAL_ROLES;

// Trợ lý AI đọc dữ liệu vận hành; tài xế/khách hàng không có màn này.
export const ASSISTANT_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
  DISPATCHER,
  WAREHOUSE,
  CUSTOMER_SERVICE,
];

export const WORKFLOW_INSTANCE_ROLES: readonly string[] = [ADMIN, MANAGER];

// Deploy definition mới là thay đổi cấu hình luồng, chỉ quản lý/admin.
export const WORKFLOW_DEPLOY_ROLES: readonly string[] = [ADMIN, MANAGER];

// Outbox là dữ liệu vận hành nội bộ, chỉ quản lý/admin xem và relay.
export const OUTBOX_ROLES: readonly string[] = [ADMIN, MANAGER];

// Automation console (run log, trigger job) chỉ dành cho quản trị viên.
export const AUTOMATION_ROLES: readonly string[] = [ADMIN];

// Telemetry/twin là dữ liệu vận hành; chỉ vai điều hành được đọc
// reading và NGSI (nhân viên kho và CSKH không còn được đọc, tài xế
// cũng không). Chỉ vai điều hành được tạo dữ liệu mô phỏng cho demo.
// Riêng endpoint twin cho phép thêm vai Tài xế qua cổng role, nhưng
// service lọc chỉ trả twin của xe tài xế đó (xem TelemetryService).
export const TELEMETRY_READ_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
  DISPATCHER,
];
export const TWIN_READ_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
  DISPATCHER,
  DRIVER,
];
export const TELEMETRY_WRITE_ROLES: readonly string[] = [
  ADMIN,
  MANAGER,
  DISPATCHER,
];

// Archive/lakehouse là dữ liệu quản trị; chỉ quản lý và quản trị viên.
export const ARCHIVE_READ_ROLES: readonly string[] = [ADMIN, MANAGER];
export const ARCHIVE_WRITE_ROLES: readonly string[] = [ADMIN, MANAGER];

export function hasAnyRole(
  callerRoles: readonly string[],
  allowed: readonly string[],
): boolean {
  return callerRoles.some((role) => allowed.includes(role));
}

const PRIVILEGED_ROLES: readonly string[] = [ADMIN, MANAGER, DISPATCHER];

// Tài xế thuần (không kèm vai điều phối/quản lý/admin) chỉ được thấy dữ
// liệu của chính mình. Nếu một tài khoản có thêm vai quản lý, coi như vai
// quản lý để không chặn nhầm.
export function isDriverOnly(callerRoles: readonly string[]): boolean {
  return (
    callerRoles.includes(DRIVER) &&
    !callerRoles.some((role) => PRIVILEGED_ROLES.includes(role))
  );
}

export function isDispatcherOrAbove(callerRoles: readonly string[]): boolean {
  return callerRoles.some((role) => PRIVILEGED_ROLES.includes(role));
}

// Form designer: quản lý tạo/sửa/publish; mọi vai nội bộ được xem và gửi.
export const FORM_WRITE_ROLES: readonly string[] = [ADMIN, MANAGER];

// OCR tài liệu/ảnh: vai vận hành được tải lên và đọc kết quả.
export const OCR_ROLES: readonly string[] = [ADMIN, MANAGER, DISPATCHER, CUSTOMER_SERVICE];
