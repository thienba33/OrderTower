// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { ApiError, apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { canAccessScreen, firstAllowedScreen } from "@/lib/roles";
import { redirect } from "next/navigation";
import OverviewClient from "./overview-client";
import { formatCompactVnd } from "@/components/ui/charts";
import { approvalTypeLabel } from "./workspace/approvals/approval-queue-types";
import type { ApiApproval } from "./workspace/approvals/approval-queue-types";
import type {
  ApiAnomaly,
  ApiDxScore,
  ApiRecommendation,
} from "./workspace/analytics/bi-dx-score-types";
import type {
  ApiAssignment,
  ApiReturn,
  ApiTicket,
} from "./customer-care/customer-care-types";
import type { ApiChannel, ApiOrder } from "./orders/orders-types";
import type {
  ApiDriver,
  ApiVehicle,
} from "./orders/[id]/order-detail-types";
import type { ApiAuditRecord, ApiWorkflowDefinition } from "./orders/[id]/order-detail-types";
import type {
  ApiDeliveryEvent,
  BiWarningRow,
  ChannelRow,
  DxSummary,
  FleetDriverRow,
  FleetVehicleRow,
  LowStockRow,
  LowStockSection,
  LowTrustRow,
  MyCallsSection,
  MyWorkSection,
  OverviewKpi,
  OverviewRange,
  OverviewView,
  RecentOrderRow,
  RevenuePoint,
  SlaRiskRow,
  SystemCard,
  TicketCard,
  TicketSection,
} from "./overview-types";
import type { ApiInventoryItem } from "./warehouse/warehouse-types";

const VN_TIMEZONE = "Asia/Ho_Chi_Minh";
const TERMINAL_STATES = ["Hoàn", "Hủy"];
// Đơn tính doanh số: đã giao hoặc đã hoàn. Đơn hủy không tính.
const DELIVERED_STATES = ["Đã giao", "Hoàn"];
const SLA_DAY_MS = 24 * 60 * 60 * 1000;
const RANGE_DAYS: Record<OverviewRange, number> = {
  today: 0,
  "7d": 7,
  "30d": 30,
};
const RANGE_LABELS: Record<OverviewRange, string> = {
  today: "Hôm nay",
  "7d": "7 ngày",
  "30d": "30 ngày",
};

// 5 loại duyệt hiện trong hàng đợi, theo đúng thứ tự của bản mẫu.
const APPROVAL_ROW_TYPES = [
  "address.low-trust",
  "customer.restrict",
  "order.overload",
  "sales.regulate",
  "ai.proposal",
];

// 4 loại rào chắn hiện trong dashboard, theo đúng thứ tự của bản mẫu.
const GUARDRAIL_LABELS = [
  "Chuyển trạng thái trái phép",
  "Tồn kho không đủ",
  "Đơn trùng",
  "Địa chỉ chưa đạt mức tối thiểu",
];

// Ngày theo giờ Việt Nam dạng YYYY-MM-DD để so sánh "hôm nay".
const dayKeyFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: VN_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function isToday(iso: string, today: string): boolean {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return false;
  }
  return dayKeyFormat.format(date) === today;
}

// ISO -> "DD/MM HH:mm" giờ Việt Nam, sai thì "-".
function formatShortDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "-";
  }
  const parts = new Intl.DateTimeFormat("vi-VN", {
    timeZone: VN_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("day")}/${get("month")} ${get("hour")}:${get("minute")}`;
}

// Mốc đầu ngày VN (ms epoch) cho ngày YYYY-MM-DD.
function dayStartMs(day: string): number {
  return Date.parse(`${day}T00:00:00+07:00`);
}

// Nhãn ngày DD/MM theo giờ VN.
function formatDayLabel(ms: number): string {
  const parts = new Intl.DateTimeFormat("vi-VN", {
    timeZone: VN_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
  }).formatToParts(new Date(ms));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("day")}/${get("month")}`;
}

// Thay đổi % so với kỳ trước, vd "+12,4%". Kỳ trước bằng 0 thì không có
// số so sánh (tránh bịa "+100%" từ số 0).
function deltaLabel(current: number, previous: number): string | null {
  if (previous <= 0) {
    return null;
  }
  const pct = ((current - previous) / previous) * 100;
  const text = new Intl.NumberFormat("vi-VN", {
    maximumFractionDigits: 1,
  }).format(pct);
  return `${pct >= 0 ? "+" : ""}${text}%`;
}

// Phân loại 1 lần chặn (audit denial) bằng chuỗi con trong detail.
// So khớp không phân biệt hoa thường vì API ghi detail dạng câu
// ("Tồn kho không đủ: ...", "Địa chỉ của đơn ... chỉ đạt mức tin cậy ...").
function classifyGuardrail(detail: string): string {
  const text = detail.toLowerCase();
  if (text.includes("tồn kho")) {
    return "Tồn kho không đủ";
  }
  if (text.includes("trùng")) {
    return "Đơn trùng";
  }
  if (text.includes("tin cậy") || text.includes("địa chỉ")) {
    return "Địa chỉ chưa đạt mức tối thiểu";
  }
  return "Chuyển trạng thái trái phép";
}

function buildSlaRows(orders: ApiOrder[], now: number): SlaRiskRow[] {
  const candidates: { deadlineMs: number | null; row: SlaRiskRow }[] = [];
  for (const order of orders) {
    if (TERMINAL_STATES.includes(order.state)) {
      continue;
    }
    const deadlineMs = order.deadline ? Date.parse(order.deadline) : NaN;
    const hasDeadline = Number.isFinite(deadlineMs);
    const overdue = hasDeadline && deadlineMs <= now;
    const soon = hasDeadline && deadlineMs > now && deadlineMs - now <= SLA_DAY_MS;
    const lowTrust = order.addressTrust !== null && order.addressTrust < 70;
    if (!overdue && !soon && !lowTrust) {
      continue;
    }
    // Đơn thỏa cả 2 điều kiện thì ưu tiên hiển thị lý do deadline.
    const risk = overdue
      ? "Quá SLA giao hẹn"
      : soon
        ? "Sắp quá SLA giao hẹn"
        : "Địa chỉ tin cậy thấp";
    const action = lowTrust
      ? "Xác nhận ĐC"
      : order.state === "Chờ kho" || order.state === "Đang đóng gói"
        ? "Ưu tiên kho"
        : "Gọi khách";
    candidates.push({
      deadlineMs: hasDeadline ? deadlineMs : null,
      row: {
        action,
        customer: order.customer,
        deadline: order.deadline ? formatShortDateTime(order.deadline) : "-",
        id: order.id,
        risk,
        status: order.state,
      },
    });
  }
  // Mốc quá hạn (thời gian trong quá khứ) tự lên trước khi xếp theo mốc
  // tăng dần; đơn không có mốc xuống cuối.
  candidates.sort((a, b) => (a.deadlineMs ?? Infinity) - (b.deadlineMs ?? Infinity));
  return candidates.map((candidate) => candidate.row);
}

// Bộ KPI theo vai: Quản trị viên giữ 5 KPI hiện có, Quản lý xem KPI
// giám sát, Điều phối viên xem KPI điều hành, Nhân viên kho và CSKH
// không có hàng KPI (chỉ thấy mục việc của mình).
type KpiSet = "current" | "manager" | "dispatcher" | "none";

function buildView(
  orders: ApiOrder[],
  approvals: ApiApproval[],
  audit: ApiAuditRecord[],
  definition: ApiWorkflowDefinition,
  opts: {
    kpiSet: KpiSet;
    // null khi nhóm dữ liệu đó tải lỗi: bỏ KPI đó, không hiện số sai.
    failedDeliveryCount: number | null;
    // Điều phối viên xem địa chỉ tin cậy thấp ở mục riêng nên bảng SLA
    // của vai này bỏ các dòng chỉ có nguy cơ tin cậy thấp.
    dispatcherSla: boolean;
    range: OverviewRange;
    // Doanh số và đơn mới trong khoảng đang xem, kèm kỳ trước để tính delta.
    revenueInRange: number;
    revenuePrev: number;
    revenueSeries: number[];
    ordersInRange: number;
    ordersPrev: number;
    ordersSeries: number[];
    // Tỉ lệ giao thành công (%), null khi chưa có đơn nào có kết quả giao.
    successRate: number | null;
  },
): OverviewView {
  const today = dayKeyFormat.format(new Date());
  const now = Date.now();

  const slaRows = buildSlaRows(orders, now);
  const denialsToday = audit.filter(
    (record) => record.action.endsWith(".denied") && isToday(record.at, today),
  );

  const counts = definition.states.map(
    (state) => orders.filter((order) => order.state === state).length,
  );
  const maxCount = counts.length > 0 ? Math.max(...counts) : 0;
  const firstMax = counts.indexOf(maxCount);

  const stateCount = (state: string) =>
    orders.filter((order) => order.state === state).length;

  const rangeLabel = RANGE_LABELS[opts.range].toLowerCase();
  const ordersDelta = deltaLabel(opts.ordersInRange, opts.ordersPrev);
  // Số đơn có nguy cơ (SLA) và số đơn địa chỉ tin cậy thấp, tính từ đơn
  // đã tải (cùng cách tính với bảng SLA và bảng địa chỉ tin cậy thấp).
  const urgentCount = slaRows.length;
  const lowTrustCount = orders.filter(
    (order) =>
      !TERMINAL_STATES.includes(order.state) &&
      order.addressTrust !== null &&
      order.addressTrust < 70,
  ).length;

  let kpis: OverviewKpi[] | null;
  if (opts.kpiSet === "current" || opts.kpiSet === "manager") {
    const revenueDelta = deltaLabel(opts.revenueInRange, opts.revenuePrev);
    kpis = [
      {
        label: `Doanh thu ${rangeLabel}`,
        value: opts.revenueInRange,
        display: formatCompactVnd(opts.revenueInRange),
        ...(revenueDelta === null
          ? {}
          : {
              deltaLabel: revenueDelta,
              deltaGood: opts.revenueInRange >= opts.revenuePrev,
            }),
        series: opts.revenueSeries,
        icon: "revenue",
      },
      {
        label: `Đơn hàng mới ${rangeLabel}`,
        value: opts.ordersInRange,
        ...(ordersDelta === null
          ? {}
          : {
              deltaLabel: ordersDelta,
              deltaGood: opts.ordersInRange >= opts.ordersPrev,
            }),
        series: opts.ordersSeries,
        icon: "orders",
      },
      ...(opts.successRate === null
        ? []
        : [
            {
              label: "Tỉ lệ giao thành công",
              value: opts.successRate,
              display: `${new Intl.NumberFormat("vi-VN", {
                maximumFractionDigits: 1,
              }).format(opts.successRate)}%`,
              icon: "success" as const,
            },
          ]),
      {
        label: "Đơn cần xử lý gấp",
        value: urgentCount,
        subLabel: `${lowTrustCount} đơn địa chỉ tin cậy thấp`,
        icon: "urgent",
      },
    ];
  } else if (opts.kpiSet === "dispatcher") {
    kpis = [
      {
        label: `Đơn mới ${rangeLabel}`,
        value: opts.ordersInRange,
        ...(ordersDelta === null
          ? {}
          : {
              deltaLabel: ordersDelta,
              deltaGood: opts.ordersInRange >= opts.ordersPrev,
            }),
        series: opts.ordersSeries,
        icon: "orders",
      },
      { label: "Đơn chờ kho", value: stateCount("Chờ kho"), icon: "package" },
      { label: "Đơn chờ điều xe", value: stateCount("Chờ điều xe"), icon: "clock" },
      { label: "Đơn đang giao", value: stateCount("Đang giao"), icon: "truck" },
      ...(opts.failedDeliveryCount === null
        ? []
        : [
            {
              label: "Giao thất bại cần xử lý lại",
              value: opts.failedDeliveryCount,
              icon: "alert" as const,
            },
          ]),
    ];
  } else {
    kpis = null;
  }

  return {
    kpis,
    flowStates: definition.states.map((label, index) => ({
      count: counts[index],
      highlight: index === firstMax,
      label,
    })),
    approvalRows: APPROVAL_ROW_TYPES.map((type) => ({
      count: approvals.filter((approval) => approval.type === type).length,
      label: approvalTypeLabel(type),
    })),
    pendingTotal: approvals.length,
    guardrailRows: GUARDRAIL_LABELS.map((label) => ({
      count: denialsToday.filter((record) => classifyGuardrail(record.detail) === label).length,
      label,
    })),
    guardrailTotal: denialsToday.length,
    slaRows: opts.dispatcherSla
      ? slaRows.filter((row) => row.risk !== "Địa chỉ tin cậy thấp")
      : slaRows,
    // Các mục theo role điền ở trang, sau khi tải xong nhóm dữ liệu
    // của role đó. null là ẩn hẳn mục đó với role hiện tại.
    dxSummary: null,
    biWarnings: null,
    ticketCard: null,
    systemCard: null,
    lowTrustRows: null,
    fleetVehicles: null,
    fleetDrivers: null,
    myWork: null,
    lowStock: null,
    myCalls: null,
    myTickets: null,
    pendingReturns: null,
    loadWarnings: [],
    // Các mục chart điền ở trang, sau khi tải xong nhóm dữ liệu của
    // role đó. null là ẩn hẳn mục đó với role hiện tại.
    range: opts.range,
    revenueChart: null,
    channelRows: null,
    recentOrders: null,
  };
}

// Lấy 1 danh sách từ API. Lỗi HTTP hoặc dữ liệu không phải mảng thì ném
// ApiError để trang quyết định hiện nhắc đăng nhập hay báo lỗi.
async function fetchList<T>(path: string): Promise<T[]> {
  const response = await apiFetch(path);
  if (!response.ok) {
    throw new ApiError(response.status, "Không thực hiện được, vui lòng thử lại sau.");
  }
  const data: unknown = await response.json();
  if (!Array.isArray(data)) {
    throw new ApiError(response.status, "Không tải được dữ liệu, vui lòng thử lại sau.");
  }
  return data as T[];
}

async function fetchDefinition(): Promise<ApiWorkflowDefinition> {
  const response = await apiFetch("/workflow/definition?definitionId=order-flow");
  if (!response.ok) {
    throw new ApiError(response.status, "Không thực hiện được, vui lòng thử lại sau.");
  }
  const data: unknown = await response.json();
  if (
    data === null ||
    typeof data !== "object" ||
    !Array.isArray((data as ApiWorkflowDefinition).states)
  ) {
    throw new ApiError(response.status, "Không tải được dữ liệu, vui lòng thử lại sau.");
  }
  return data as ApiWorkflowDefinition;
}

// Lấy 1 đối tượng từ API, trả null khi API trả null. Sai dạng khác thì
// ném lỗi. Dùng cho /bi/dx-score và /bi/anomalies vì 2 endpoint này trả
// object {referenceDate, ...}, không phải mảng (lỗi màn BI từng mắc:
// dùng fetchList cho 2 endpoint này thì luôn ném lỗi).
async function fetchObject<T>(path: string): Promise<T | null> {
  const response = await apiFetch(path);
  if (!response.ok) {
    throw new ApiError(response.status, "Không thực hiện được, vui lòng thử lại sau.");
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return null;
  }
  if (data === null) {
    return null;
  }
  if (typeof data !== "object" || Array.isArray(data)) {
    throw new ApiError(response.status, "Không tải được dữ liệu, vui lòng thử lại sau.");
  }
  return data as T;
}

// Hình trả về của GET /api/bi/anomalies, so khớp
// services/api/src/bi/bi.service.ts.
interface BiAnomaliesResponse {
  referenceDate: string | null;
  anomalies: ApiAnomaly[];
}

export default async function OverviewPage({
  searchParams,
}: {
  searchParams?: { auth?: string | string[]; range?: string | string[] };
}) {
  const rangeParam = Array.isArray(searchParams?.range)
    ? searchParams?.range[0]
    : searchParams?.range;
  const range: OverviewRange =
    rangeParam === "today" || rangeParam === "30d" ? rangeParam : "7d";
  const session = await getSession();
  if (!session) {
    // Chưa đăng nhập thì chuyển thẳng tới trang đăng nhập của Keycloak,
    // không hiện khung dashboard kèm dòng nhắc đăng nhập. Ngoại lệ duy
    // nhất: callback đăng nhập báo lỗi (?auth=error) thì giữ lại dòng
    // nhắc để người dùng biết lần đăng nhập vừa rồi đã thất bại, tránh
    // vòng lặp chuyển hướng âm thầm giữa app và Keycloak.
    if (searchParams?.auth !== 'error') {
      redirect('/api/auth/login');
    }
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold text-gray-900">Tổng quan điều hành</h1>
        <p className="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
          Bạn chưa đăng nhập.{" "}
          <Link href="/api/auth/login" className="font-medium text-red-700 underline">
            Đăng nhập
          </Link>{" "}
          để xem tổng quan từ API.
        </p>
      </div>
    );
  }

  // Trang chủ là màn Tổng quan; vai không được xem Tổng quan thì chuyển
  // về màn đầu tiên được phép của vai đó (Tài xế -> /driver, Khách hàng
  // mô phỏng -> /tracking).
  if (!canAccessScreen("/", session.roles)) {
    redirect(firstAllowedScreen(session.roles));
  }

  const isAdmin = session.roles.includes("Quản trị viên");
  const isManager = session.roles.includes("Quản lý");
  const isDispatcher = session.roles.includes("Điều phối viên");
  const isWarehouse = session.roles.includes("Nhân viên kho");
  const isCskh = session.roles.includes("Nhân viên chăm sóc khách hàng");

  let orders: ApiOrder[];
  let approvals: ApiApproval[];
  let audit: ApiAuditRecord[];
  let definition: ApiWorkflowDefinition;
  try {
    // Chỉ vai có quyền đọc hàng đợi duyệt mới gọi endpoint này; vai khác
    // nhận mảng rỗng để trang Tổng quan vẫn tải được phần của mình.
    const canReadApprovals = isAdmin || isManager || isDispatcher;
    const [orderList, approvalList, auditList, definitionData] =
      await Promise.all([
        fetchList<ApiOrder>("/orders"),
        canReadApprovals
          ? fetchList<ApiApproval>("/approvals?status=pending")
          : Promise.resolve([] as ApiApproval[]),
        fetchList<ApiAuditRecord>("/audit"),
        fetchDefinition(),
      ]);
    orders = orderList;
    approvals = approvalList;
    audit = auditList;
    definition = definitionData;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return (
        <div className="flex flex-col gap-4">
          <h1 className="text-2xl font-semibold text-gray-900">Tổng quan điều hành</h1>
          <p className="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
            Phiên đăng nhập đã hết hạn.{" "}
            <Link href="/api/auth/login" className="font-medium text-red-700 underline">
              Đăng nhập lại
            </Link>{" "}
            để xem tổng quan từ API.
          </p>
        </div>
      );
    }
    const message =
      error instanceof Error ? error.message : "Không tải được tổng quan.";
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold text-gray-900">Tổng quan điều hành</h1>
        <p className="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
          Không tải được tổng quan: {message}
        </p>
      </div>
    );
  }

  // Dữ liệu bổ sung tải riêng theo role, mỗi nhóm lỗi thì chỉ hỏng mục
  // của nhóm đó (ghi vào loadWarnings để client hiện cảnh báo), các mục
  // chính vẫn hiện như thường.
  const loadWarnings: string[] = [];

  // Khoảng thời gian đang xem (mặc định 7 ngày) và chuỗi số liệu theo
  // ngày/giờ trong khoảng, tính từ đơn đã tải. Kỳ trước dài bằng kỳ
  // này, lùi ngay trước khoảng đang xem, để tính delta.
  const nowMs = Date.now();
  const todayKey = dayKeyFormat.format(new Date(nowMs));
  const rangeDays = RANGE_DAYS[range];
  const bucketMs = range === "today" ? 60 * 60 * 1000 : SLA_DAY_MS;
  const bucketCount = range === "today" ? 24 : rangeDays;
  const windowStartMs =
    range === "today"
      ? dayStartMs(todayKey)
      : dayStartMs(todayKey) - (rangeDays - 1) * SLA_DAY_MS;
  const windowLenMs = nowMs - windowStartMs;
  const bucketIndex = (ms: number): number =>
    Math.floor((ms - windowStartMs) / bucketMs);
  const inWindow = (ms: number): boolean =>
    ms >= windowStartMs && ms <= nowMs;
  const inPrevWindow = (ms: number): boolean =>
    ms >= windowStartMs - windowLenMs && ms < windowStartMs;

  const revenueSeries: number[] = new Array<number>(bucketCount).fill(0);
  const ordersSeries: number[] = new Array<number>(bucketCount).fill(0);
  let revenueInRange = 0;
  let revenuePrev = 0;
  let ordersInRange = 0;
  let ordersPrev = 0;
  for (const order of orders) {
    const createdMs = Date.parse(order.createdAt);
    if (Number.isNaN(createdMs)) {
      continue;
    }
    const delivered = DELIVERED_STATES.includes(order.state);
    if (inWindow(createdMs)) {
      ordersInRange += 1;
      const index = bucketIndex(createdMs);
      if (index >= 0 && index < bucketCount) {
        ordersSeries[index] += 1;
        if (delivered) {
          revenueSeries[index] += order.total;
        }
      }
      if (delivered) {
        revenueInRange += order.total;
      }
    } else if (inPrevWindow(createdMs)) {
      ordersPrev += 1;
      if (delivered) {
        revenuePrev += order.total;
      }
    }
  }
  const revenueChart: RevenuePoint[] = revenueSeries.map((revenue, index) => ({
    label:
      range === "today"
        ? `${String(index).padStart(2, "0")}:00`
        : formatDayLabel(windowStartMs + index * SLA_DAY_MS),
    revenue,
    orders: ordersSeries[index],
  }));

  // Đơn theo kênh trong khoảng đang xem + 5 đơn mới nhất (Quản trị viên,
  // Quản lý, Điều phối viên). Kênh tải lỗi thì chỉ ẩn mục kênh.
  let channelRows: ChannelRow[] | null = null;
  let recentOrders: RecentOrderRow[] | null = null;
  if (isAdmin || isManager || isDispatcher) {
    recentOrders = [...orders]
      .sort((a, b) =>
        a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0,
      )
      .slice(0, 5)
      .map((order) => ({
        id: order.id,
        customer: order.customer,
        product:
          order.items.length === 0
            ? "-"
            : `${order.items[0].sku} x${order.items[0].quantity}${
                order.items.length > 1 ? ` +${order.items.length - 1}` : ""
              }`,
        trust: order.addressTrust,
        level: order.addressLevel,
        status: order.state,
        total: order.total,
      }));
    try {
      const channels = await fetchList<ApiChannel>("/channels");
      const channelNameById = new Map(
        channels.map((channel) => [channel.id, channel.name]),
      );
      const byChannel = new Map<string, number>();
      for (const order of orders) {
        const createdMs = Date.parse(order.createdAt);
        if (Number.isNaN(createdMs) || !inWindow(createdMs)) {
          continue;
        }
        const label =
          order.channelId === null
            ? "Chưa có kênh"
            : (channelNameById.get(order.channelId) ?? "Kênh khác");
        byChannel.set(label, (byChannel.get(label) ?? 0) + 1);
      }
      channelRows = Array.from(byChannel.entries())
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count);
    } catch {
      loadWarnings.push("Đơn theo kênh");
    }
  }

  // DX-Score + cảnh báo BI (Quản trị viên, Quản lý). Gọi GET anomalies
  // trước vì nó có tác dụng phụ tạo đề xuất cho bất thường mới (như màn
  // BI), rồi mới đọc đề xuất để đối chiếu trạng thái xử lý.
  let dxSummary: DxSummary | null = null;
  let biWarnings: BiWarningRow[] | null = null;
  // Số chỉ số BI có nguồn dữ liệu (n trong ApiDxRatio): dùng cho thẻ
  // Hệ thống; null khi nhóm DX tải lỗi thì ẩn dòng đó.
  let biIndicatorCount: number | null = null;
  if (isAdmin || isManager) {
    try {
      const anomaliesRes = await fetchObject<BiAnomaliesResponse>(
        "/bi/anomalies",
      );
      if (anomaliesRes === null) {
        throw new ApiError(502, "Không tải được dữ liệu, vui lòng thử lại sau.");
      }
      const [recommendations, score] = await Promise.all([
        fetchList<ApiRecommendation>("/bi/recommendations"),
        fetchObject<ApiDxScore>("/bi/dx-score"),
      ]);
      if (score !== null) {
        dxSummary = {
          total: score.total,
          p: score.p.score,
          d: score.d.score,
          i: score.i.score,
          h: score.h.score,
          d1Note: score.d.attributedIndicators.note,
        };
        biIndicatorCount = score.d.attributedIndicators.n;
      }
      // Bất thường chưa xử lý = chưa có đề xuất đã quyết (duyệt hoặc từ
      // chối). API bất thường không có trạng thái xử lý nên phải đối
      // chiếu qua anomalyKey của đề xuất.
      const decided = new Set(
        recommendations
          .filter((rec) => rec.status !== "Chờ duyệt")
          .map((rec) => rec.anomalyKey),
      );
      biWarnings = anomaliesRes.anomalies
        .filter((anomaly) => !decided.has(anomaly.key))
        .map((anomaly) => ({
          key: anomaly.key,
          title: anomaly.title,
          detail: anomaly.detail,
        }));
    } catch {
      loadWarnings.push("DX-Score và cảnh báo BI");
    }
  }

  // Sự kiện giao hàng (Quản trị viên, Quản lý, Điều phối viên): đếm đơn
  // giao thất bại và tỉ lệ giao thành công. Tỉ lệ = đơn đã giao / (đơn
  // đã giao + đơn đang có sự kiện giao thất bại chưa xong).
  let failedDeliveryCount: number | null = null;
  let successRate: number | null = null;
  if (isAdmin || isManager || isDispatcher) {
    try {
      const events = await fetchList<ApiDeliveryEvent>("/delivery-events");
      const failedOrderIds = new Set(
        events
          .filter((event) => event.type === "Giao thất bại")
          .map((event) => event.orderId),
      );
      const failed = orders.filter(
        (order) =>
          !TERMINAL_STATES.includes(order.state) &&
          failedOrderIds.has(order.id),
      );
      const delivered = orders.filter((order) =>
        DELIVERED_STATES.includes(order.state),
      );
      failedDeliveryCount = failed.length;
      const outcomes = delivered.length + failed.length;
      successRate =
        outcomes === 0 ? null : (delivered.length / outcomes) * 100;
    } catch {
      loadWarnings.push("Đơn giao thất bại");
    }
  }

  // Xe + tài xế sẵn sàng (Điều phối viên).
  let fleetVehicles: FleetVehicleRow[] | null = null;
  let fleetDrivers: FleetDriverRow[] | null = null;
  if (isDispatcher) {
    try {
      const [vehicles, drivers] = await Promise.all([
        fetchList<ApiVehicle>("/vehicles"),
        fetchList<ApiDriver>("/drivers"),
      ]);
      fleetVehicles = vehicles
        .filter((vehicle) => vehicle.status === "Sẵn sàng")
        .map((vehicle) => ({
          id: vehicle.id,
          plate: vehicle.plate,
          type: vehicle.type,
        }));
      fleetDrivers = drivers
        .filter((driver) => driver.status === "Sẵn sàng")
        .map((driver) => ({
          id: driver.id,
          name: driver.name,
          phone: driver.phone,
        }));
    } catch {
      loadWarnings.push("Xe và tài xế sẵn sàng");
    }
  }

  // Tồn kho cần chú ý (vai xem được màn Kho): mặt hàng tồn <= 100, lấy
  // 5 mặt hàng tồn thấp nhất. Ngưỡng 100 theo đúng quy ước hiển thị của
  // màn Kho (LOW_STOCK_THRESHOLD).
  let lowStock: LowStockSection | null = null;
  // Tổng số mặt hàng tồn kho: dùng cho thẻ Hệ thống; null khi nhóm
  // tồn kho tải lỗi thì ẩn dòng đó.
  let inventoryTotal: number | null = null;
  if (isAdmin || isManager || isDispatcher) {
    try {
      const items = await fetchList<ApiInventoryItem>("/inventory");
      inventoryTotal = items.length;
      const low = items
        .filter((item) => item.stock <= 100)
        .sort((a, b) => a.stock - b.stock);
      lowStock = {
        total: low.length,
        rows: low.slice(0, 5).map((item) => ({
          sku: item.sku,
          name: item.name,
          stock: item.stock,
          unit: item.unit,
          status: item.stock === 0 ? "Hết hàng" : "Sắp hết",
        })),
      };
    } catch {
      loadWarnings.push("Tồn kho cần chú ý");
    }
  }

  // Ticket chờ duyệt (Quản trị viên, Quản lý): đếm từ /tickets thật,
  // rows chỉ lấy ticket chờ duyệt mới nhất.
  let ticketCard: TicketCard | null = null;
  if (isAdmin || isManager) {
    try {
      const tickets = await fetchList<ApiTicket>("/tickets");
      const pending = tickets
        .filter((ticket) => ticket.status === "Chờ duyệt")
        .sort((a, b) =>
          a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0,
        );
      ticketCard = {
        total: tickets.length,
        pendingApproval: pending.length,
        rows: pending.slice(0, 5).map((ticket) => ({
          id: ticket.id,
          type: ticket.type,
          orderId: ticket.orderId,
          status: ticket.status,
        })),
      };
    } catch {
      loadWarnings.push("Ticket chờ duyệt");
    }
  }

  // Tài khoản demo: chỉ Quản trị viên đọc được qua /admin/users
  // (endpoint này chặn vai Quản lý); tải lỗi thì ẩn dòng đó.
  let userCount: number | null = null;
  if (isAdmin) {
    try {
      const users = await fetchList<{ id: string }>("/admin/users?max=100");
      userCount = users.length;
    } catch {
      loadWarnings.push("Tài khoản demo");
    }
  }

  // Địa chỉ tin cậy thấp chờ xác nhận (Điều phối viên): tính từ đơn đã
  // tải, không cần gọi thêm API.
  const lowTrustRows: LowTrustRow[] = orders
    .filter(
      (order) =>
        !TERMINAL_STATES.includes(order.state) &&
        order.addressTrust !== null &&
        order.addressTrust < 70,
    )
    .map((order) => ({
      id: order.id,
      customer: order.customer,
      trust: order.addressTrust as number,
      deadline: order.deadline ? formatShortDateTime(order.deadline) : "-",
    }))
    .sort((a, b) => a.trust - b.trust);

  // Việc của tôi (Nhân viên kho). Mục SKU sắp hết không hiện cho nhân
  // viên kho nữa: quản lý tồn kho (nhập thêm, thêm sản phẩm, sửa giá) đã
  // chuyển sang chỉ Quản lý/Admin làm, nhân viên kho chỉ đóng gói.
  let myWork: MyWorkSection | null = null;
  if (isWarehouse) {
    try {
      const assignments = await fetchList<ApiAssignment>(
        `/assignments?kind=warehouse&assignedTo=${encodeURIComponent(session.username)}`,
      );
      const orderById = new Map(orders.map((order) => [order.id, order]));
      const active = assignments
        .filter(
          (item) =>
            item.kind === "warehouse" &&
            item.assignedTo === session.username &&
            (item.status === "Chờ xử lý" || item.status === "Đang xử lý"),
        )
        .sort((a, b) =>
          a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0,
        );
      myWork = {
        waiting: active.filter((item) => item.status === "Chờ xử lý").length,
        packing: active.filter((item) => item.status === "Đang xử lý").length,
        rows: active.slice(0, 5).map((item) => {
          const order = orderById.get(item.orderId);
          return {
            orderId: item.orderId,
            customer: order?.customer ?? "-",
            orderState: order?.state ?? "-",
            status: item.status,
          };
        }),
      };
    } catch {
      loadWarnings.push("Việc của tôi");
    }
  }

  // Cuộc gọi + ticket + hoàn hàng (Nhân viên CSKH).
  let myCalls: MyCallsSection | null = null;
  let myTickets: TicketSection | null = null;
  let pendingReturns: number | null = null;
  if (isCskh) {
    try {
      const [assignments, tickets, returns] = await Promise.all([
        fetchList<ApiAssignment>(
          `/assignments?kind=telesale&assignedTo=${encodeURIComponent(session.username)}`,
        ),
        fetchList<ApiTicket>("/tickets"),
        fetchList<ApiReturn>("/returns"),
      ]);
      const orderById = new Map(orders.map((order) => [order.id, order]));
      const mine = assignments
        .filter(
          (item) =>
            item.kind === "telesale" && item.assignedTo === session.username,
        )
        .sort((a, b) =>
          a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0,
        );
      const activeCalls = mine.filter(
        (item) => item.status === "Chờ xử lý" || item.status === "Đang xử lý",
      );
      myCalls = {
        waiting: mine.filter((item) => item.status === "Chờ xử lý").length,
        inProgress: mine.filter((item) => item.status === "Đang xử lý").length,
        rows: activeCalls.slice(0, 5).map((item) => ({
          orderId: item.orderId,
          customer: orderById.get(item.orderId)?.customer ?? "-",
          status: item.status,
        })),
      };
      // Ticket đang mở của cả nhóm CSKH, không lọc theo người xử lý.
      const open = tickets
        .filter((ticket) => ticket.status !== "Đã đóng")
        .sort((a, b) =>
          a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0,
        );
      myTickets = {
        fresh: tickets.filter((ticket) => ticket.status === "Mới").length,
        inProgress: tickets.filter((ticket) => ticket.status === "Đang xử lý")
          .length,
        waitingCustomer: tickets.filter((ticket) => ticket.status === "Chờ khách")
          .length,
        rows: open.slice(0, 5).map((ticket) => ({
          id: ticket.id,
          customer: ticket.customer,
          orderId: ticket.orderId,
          type: ticket.type,
          status: ticket.status,
        })),
      };
      pendingReturns = returns.filter(
        (ret) => ret.status === "Chờ xử lý",
      ).length;
    } catch {
      loadWarnings.push("Cuộc gọi, ticket và hoàn hàng của tôi");
    }
  }

  const kpiSet: KpiSet = isAdmin
    ? "current"
    : isManager
      ? "manager"
      : isDispatcher
        ? "dispatcher"
        : "none";
  const view = buildView(orders, approvals, audit, definition, {
    kpiSet,
    failedDeliveryCount,
    dispatcherSla: isDispatcher && !isAdmin && !isManager,
    range,
    revenueInRange,
    revenuePrev,
    revenueSeries,
    ordersInRange,
    ordersPrev,
    ordersSeries,
    successRate,
  });
  view.dxSummary = dxSummary;
  view.biWarnings = biWarnings;
  view.ticketCard = ticketCard;
  // Thẻ Hệ thống: chỉ hiện khi có ít nhất 1 số đếm được từ API thật;
  // số vai là 7 vai cố định của nền tảng.
  if (
    inventoryTotal !== null ||
    biIndicatorCount !== null ||
    ticketCard !== null ||
    userCount !== null
  ) {
    view.systemCard = {
      roles: 7,
      users: userCount,
      items: inventoryTotal,
      indicators: biIndicatorCount,
      tickets: ticketCard === null ? null : ticketCard.total,
    };
  }
  view.lowTrustRows = isDispatcher ? lowTrustRows : null;
  view.fleetVehicles = fleetVehicles;
  view.fleetDrivers = fleetDrivers;
  view.myWork = myWork;
  view.lowStock = lowStock;
  view.myCalls = myCalls;
  view.myTickets = myTickets;
  view.pendingReturns = pendingReturns;
  view.loadWarnings = loadWarnings;
  view.revenueChart = isAdmin || isManager ? revenueChart : null;
  view.channelRows = channelRows;
  view.recentOrders = recentOrders;

  // Ẩn hẳn mục role không làm. Tài khoản nhiều vai thì hợp nhất các
  // mục của các vai đó (cùng quy ước hợp nhất trong lib/roles.ts).
  if (!(isAdmin || isManager || isDispatcher)) {
    view.flowStates = null;
    view.slaRows = null;
  }
  if (!(isAdmin || isManager)) {
    view.approvalRows = null;
    view.guardrailRows = null;
    view.dxSummary = null;
    view.biWarnings = null;
  }

  return <OverviewClient view={view} />;
}
