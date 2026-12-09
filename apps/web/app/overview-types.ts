// SPDX-License-Identifier: Apache-2.0

// Hình dữ liệu đã tính cho màn Tổng quan: server tính từ API thật, client
// chỉ hiển thị và giữ state phân trang. Kiểu dữ liệu mẫu trong
// data/overview.ts là dữ liệu đóng băng nên không dùng lại ở đây.
//
// Tổng quan là trang chủ của từng role: mỗi mục chỉ hiện với role làm
// việc đó. Trong OverviewView, mục nào là null thì client ẩn hẳn mục đó,
// không hiện số 0 hay mục trống. Mục nào là mảng rỗng (hoặc 0) thì vẫn
// hiện với trạng thái trống, vì đó là dữ liệu thật của role đó.

export type KpiIcon =
  | "revenue"
  | "orders"
  | "success"
  | "urgent"
  | "clock"
  | "truck"
  | "alert"
  | "package";

export interface OverviewKpi {
  label: string;
  value: number;
  // Chuỗi hiển thị thay cho value khi cần định dạng (vd "312,4 tr đ",
  // "96,2%"). Không có thì hiện value dạng số thường.
  display?: string;
  // Thay đổi so với kỳ trước, vd "+12,4%". Không có thì không hiện.
  deltaLabel?: string;
  deltaGood?: boolean;
  // Chuỗi số cho sparkline. Không có thì thẻ KPI không vẽ sparkline.
  series?: number[];
  icon?: KpiIcon;
  // Dòng phụ ngắn dưới số liệu, vd số đơn địa chỉ tin cậy thấp.
  subLabel?: string;
}

// Điểm dữ liệu 1 ngày (hoặc 1 giờ với khoảng "Hôm nay") cho biểu đồ doanh thu.
export interface RevenuePoint {
  label: string;
  revenue: number;
  orders: number;
}

export interface ChannelRow {
  label: string;
  count: number;
}

// Đơn gần đây: 5 đơn mới nhất, kèm điểm tin cậy địa chỉ.
export interface RecentOrderRow {
  id: string;
  customer: string;
  product: string;
  trust: number | null;
  level: "Tin cậy cao" | "Cần lưu ý" | "Rủi ro cao" | null;
  status: string;
  total: number;
}

export type OverviewRange = "today" | "7d" | "30d";

export interface OrderFlowState {
  count: number;
  highlight: boolean;
  label: string;
}

export interface OverviewCountRow {
  count: number;
  label: string;
}

export interface SlaRiskRow {
  action: string;
  customer: string;
  deadline: string;
  id: string;
  risk: string;
  status: string;
}

// Tóm tắt DX-Score: chỉ Quản trị viên và Quản lý thấy. d1Note là dòng
// bằng chứng D1 từ API (số chỉ số BI kèm nguồn và ngày tham chiếu), giữ
// nguyên theo quyết định ngày 02/12.
export interface DxSummary {
  total: number;
  p: number;
  d: number;
  i: number;
  h: number;
  d1Note?: string;
}

// Ticket chờ duyệt trên Tổng quan (Quản trị viên, Quản lý): đếm từ
// /tickets thật, rows chỉ lấy ticket chờ duyệt mới nhất.
export interface TicketCardRow {
  id: string;
  type: string;
  orderId: string;
  status: string;
}

export interface TicketCard {
  total: number;
  pendingApproval: number;
  rows: TicketCardRow[];
}

// Hệ thống trên Tổng quan (Quản trị viên, Quản lý). Vai trò là số vai
// cố định của nền tảng (7 vai trong Keycloak realm, xem
// services/api/src/auth/roles.ts); các số còn lại đếm từ API thật
// (tài khoản chỉ Quản trị viên đọc được qua /admin/users, null là ẩn
// dòng đó thay vì hiện số sai).
export interface SystemCard {
  roles: number;
  users: number | null;
  items: number | null;
  indicators: number | null;
  tickets: number | null;
}

// Cảnh báo BI chưa xử lý: bất thường chưa có đề xuất đã quyết (duyệt
// hoặc từ chối). API bất thường không có trạng thái xử lý nên tính bằng
// cách đối chiếu với đề xuất qua anomalyKey.
export interface BiWarningRow {
  key: string;
  title: string;
  detail: string;
}

// Đơn địa chỉ tin cậy thấp chờ xác nhận: chỉ Điều phối viên thấy.
export interface LowTrustRow {
  id: string;
  customer: string;
  trust: number;
  deadline: string;
}

// Xe và tài xế sẵn sàng: chỉ Điều phối viên thấy.
export interface FleetVehicleRow {
  id: string;
  plate: string;
  type: string;
}

export interface FleetDriverRow {
  id: string;
  name: string;
  phone: string;
}

// Việc của tôi ở kho: phân đơn kho giao cho tài khoản đang đăng nhập,
// đang hoạt động (Chờ xử lý = đang chờ, Đang xử lý = đang đóng gói).
// rows chỉ lấy 5 phân đơn mới nhất; waiting/packing là tổng số.
export interface MyWorkRow {
  orderId: string;
  customer: string;
  orderState: string;
  status: string;
}

export interface MyWorkSection {
  waiting: number;
  packing: number;
  rows: MyWorkRow[];
}

// SKU sắp hết/hết hàng ở kho: theo đúng quy ước hiển thị của màn Kho
// (tồn 0 là Hết hàng, tồn <= 100 là Sắp hết). rows chỉ lấy 5 SKU tồn
// thấp nhất; total là tổng số SKU sắp hết/hết hàng.
export interface LowStockRow {
  sku: string;
  name: string;
  stock: number;
  unit: string;
  status: "Hết hàng" | "Sắp hết";
}

export interface LowStockSection {
  total: number;
  rows: LowStockRow[];
}

// Việc của tôi ở CSKH: phân đơn telesale giao cho tài khoản đang đăng
// nhập. rows chỉ lấy 5 phân đơn đang hoạt động mới nhất.
export interface MyCallRow {
  orderId: string;
  customer: string;
  status: string;
}

export interface MyCallsSection {
  waiting: number;
  inProgress: number;
  rows: MyCallRow[];
}

// Ticket đang mở (Mới/Đang xử lý/Chờ khách) của cả nhóm CSKH, không
// lọc theo người xử lý. rows chỉ lấy 5 ticket mở mới cập nhật nhất.
export interface OpenTicketRow {
  id: string;
  customer: string;
  orderId: string;
  type: string;
  status: string;
}

export interface TicketSection {
  fresh: number;
  inProgress: number;
  waitingCustomer: number;
  rows: OpenTicketRow[];
}

// Sự kiện giao hàng: chỉ lấy trường Tổng quan dùng để đếm đơn giao
// thất bại cần xử lý lại.
export interface ApiDeliveryEvent {
  orderId: string;
  type: string;
}

export interface OverviewView {
  kpis: OverviewKpi[] | null;
  flowStates: OrderFlowState[] | null;
  approvalRows: OverviewCountRow[] | null;
  pendingTotal: number;
  guardrailRows: OverviewCountRow[] | null;
  guardrailTotal: number;
  slaRows: SlaRiskRow[] | null;
  dxSummary: DxSummary | null;
  biWarnings: BiWarningRow[] | null;
  ticketCard: TicketCard | null;
  systemCard: SystemCard | null;
  lowTrustRows: LowTrustRow[] | null;
  fleetVehicles: FleetVehicleRow[] | null;
  fleetDrivers: FleetDriverRow[] | null;
  myWork: MyWorkSection | null;
  lowStock: LowStockSection | null;
  myCalls: MyCallsSection | null;
  myTickets: TicketSection | null;
  pendingReturns: number | null;
  // Nhóm dữ liệu bổ sung nào tải lỗi: client hiện cảnh báo, mục đó ẩn.
  loadWarnings: string[];
  // Khoảng thời gian đang xem (mặc định 7 ngày). KPI doanh thu/đơn mới,
  // biểu đồ doanh thu và thanh kênh tính theo khoảng này.
  range: OverviewRange;
  // Chuỗi doanh thu và số đơn theo ngày/giờ. null khi vai không xem BI.
  revenueChart: RevenuePoint[] | null;
  // Đơn theo kênh trong khoảng đang xem. null khi vai không xem đơn.
  channelRows: ChannelRow[] | null;
  // 5 đơn mới nhất. null khi vai không xem đơn.
  recentOrders: RecentOrderRow[] | null;
}
