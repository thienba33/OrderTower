// SPDX-License-Identifier: Apache-2.0
import { redirect } from "next/navigation";
import { ApiError, apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";
import { AccessDenied } from "@/components/layout/AccessDenied";
import CskhClient from "./customer-care-client";
import { callOrderActionText } from "./customer-care-types";
import type {
  ApiAssignment,
  ApiCallLog,
  ApiCallStats,
  ApiReturn,
  ApiTicket,
  ApiTicketKpis,
  CallOrderInfo,
  CallStatsError,
  CallsError,
  CskhAgentStatus,
  PriorityRow,
  ReturnChannelStat,
  ReturnsError,
  RoutedOrder,
  TicketsError,
} from "./customer-care-types";
import type {
  ApiChannel,
  ApiInventoryItem,
  ApiOrder,
} from "../orders/orders-types";
import type { ApiRestrictedFlagDetail } from "../restricted-list/restricted-list-types";
import type {
  ContactHistoryRow,
  TicketChannel,
  TicketRow,
} from "../../data/cskh";

// Lấy danh sách từ API, trả về mảng đã kiểm tra dạng.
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

// Lấy 1 object từ API, trả về object đã kiểm tra dạng (dùng cho KPI).
async function fetchObject<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) {
    throw new ApiError(response.status, "Không thực hiện được, vui lòng thử lại sau.");
  }
  const data: unknown = await response.json();
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new ApiError(response.status, "Không tải được dữ liệu, vui lòng thử lại sau.");
  }
  return data as T;
}

// Tính hoàn hàng theo từng kênh từ 3 danh sách API: đơn của kênh nào
// thì tính vào kênh đó, trả hàng theo đơn của kênh đó.
function buildReturnChannels(
  returns: ApiReturn[],
  orders: ApiOrder[],
  channels: ApiChannel[],
): ReturnChannelStat[] {
  const orderChannel = new Map(
    orders.map((order) => [order.id, order.channelId]),
  );
  return channels.map((channel) => {
    const orderCount = orders.filter(
      (order) => order.channelId === channel.id,
    ).length;
    const returnCount = returns.filter(
      (ret) => orderChannel.get(ret.orderId) === channel.id,
    ).length;
    return {
      channel: channel.name,
      returns: returnCount,
      orders: orderCount,
      percent:
        orderCount === 0 ? 0 : Math.round((returnCount / orderCount) * 100),
    };
  });
}

const VN_TIMEZONE = "Asia/Ho_Chi_Minh";
const TERMINAL_STATES = ["Hoàn", "Hủy"];
const SLA_WINDOW_MS = 24 * 60 * 60 * 1000;
const HIGH_VALUE_TOTAL = 300000;
const LOW_TRUST_THRESHOLD = 70;

// Mốc giao hẹn dạng "DD/MM HH:mm" giờ Việt Nam, sai thì "-".
function formatDeadline(iso: string | null): string {
  if (iso === null) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  const parts = new Intl.DateTimeFormat("vi-VN", {
    timeZone: VN_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("day")}/${get("month")} ${get("hour")}:${get("minute")}`;
}

// Giờ "HH:mm" của mốc giao hẹn, giờ Việt Nam, sai thì "".
function formatDeadlineTime(iso: string | null): string {
  if (iso === null) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("vi-VN", {
    timeZone: VN_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("hour")}:${get("minute")}`;
}

// Mô tả 1 đơn cho cuộc gọi: lý do, gợi ý, ETA, mốc giao, sản phẩm,
// kênh. Dùng chung cho bảng đơn ưu tiên và thông tin đầy đủ của dòng
// việc. Lý do và gợi ý suy ra từ dữ liệu thật, theo thứ tự ưu tiên:
// lỗi phân tách -> tin cậy thấp -> đơn giá trị cao -> sắp/quá SLA
// -> đang Chờ chia -> còn lại. Phải khớp đúng toPriorityRow /
// toDisplayRow ở services/api/src/ai-assignments/telesale-priority.ts.
function describeOrderForCall(
  order: ApiOrder,
  channelName: string,
  productNameBySku: Map<string, string>,
  now: number,
): {
  reason: string;
  suggestion: string;
  eta: string;
  etaMinutes: number | null;
  deadline: string;
  product: string;
  channel: string;
  withinSlaWindow: boolean;
  lowTrust: boolean;
  splitError: boolean;
  routed: boolean;
} {
  const deadlineMs = order.deadline === null ? null : Date.parse(order.deadline);
  const validDeadline = deadlineMs !== null && !Number.isNaN(deadlineMs);
  const overdue = validDeadline && (deadlineMs as number) <= now;
  const withinSlaWindow =
    validDeadline && (deadlineMs as number) - now <= SLA_WINDOW_MS;
  const lowTrust = order.addressTrust !== null && order.addressTrust < LOW_TRUST_THRESHOLD;
  const splitError =
    order.address?.splitError !== undefined && order.address.splitError !== null;
  const routed = order.routedToCskhAt !== null;

  let reason: string;
  let suggestion: string;
  if (splitError) {
    reason = "Lỗi phân tách";
    suggestion = "Gọi xác nhận địa chỉ";
  } else if (lowTrust) {
    reason = "Địa chỉ độ tin cậy thấp";
    suggestion = "Xác nhận địa chỉ";
  } else if (order.total >= HIGH_VALUE_TOTAL) {
    reason = "Đơn giá trị cao";
    suggestion = "Xác nhận COD";
  } else if (withinSlaWindow) {
    reason = overdue ? "Quá SLA giao hẹn" : "Sắp quá SLA giao hẹn";
    suggestion = `Gọi trước ${formatDeadlineTime(order.deadline)}`;
  } else if (routed) {
    reason = "Chờ chia cho CSKH";
    suggestion = "Chia cho CSKH";
  } else {
    reason = "-";
    suggestion = "Nhắc nhận hàng";
  }

  let eta: string;
  let etaMinutes: number | null;
  if (!validDeadline) {
    eta = "-";
    etaMinutes = null;
  } else if (overdue) {
    eta = "Quá hạn";
    etaMinutes = -1;
  } else {
    const minutes = Math.floor(((deadlineMs as number) - now) / 60000);
    eta = `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}`;
    etaMinutes = minutes;
  }

  return {
    reason,
    suggestion,
    eta,
    etaMinutes,
    deadline: formatDeadline(order.deadline),
    product: order.items
      .map((item) => `${productNameBySku.get(item.sku) ?? item.sku} x${item.quantity}`)
      .join(", "),
    channel: channelName,
    withinSlaWindow,
    lowTrust,
    splitError,
    routed,
  };
}

// Địa chỉ nối đủ cấp, thiếu thì chuỗi thô khách ghi, không có thì "-".
// Cùng luật với joinAddress ở màn phân tách địa chỉ.
function joinAddressParts(order: ApiOrder): string {
  const parts = [
    order.address?.street,
    order.address?.ward,
    order.address?.district,
    order.address?.province,
  ].filter((part) => part !== undefined && part.trim() !== "");
  if (parts.length > 0) return parts.join(", ");
  if (order.address?.raw !== undefined && order.address.raw.trim() !== "") {
    return order.address.raw;
  }
  return "-";
}

// Thông tin đầy đủ của mọi đơn để hiện trong dòng việc của CSKH: nối
// từ đơn thật (địa chỉ, tin cậy, tổng tiền, trạng thái) với mô tả cuộc
// gọi ở trên. Đơn vào hàng chờ vì lỗi tách hoặc khách hạn chế thì lý do
// là lý do vào hàng chờ (truyền từ routedReasonById), không phải lý do
// ưu tiên.
function buildCallOrderInfo(
  orders: ApiOrder[],
  channels: ApiChannel[],
  products: ApiInventoryItem[],
  routedReasonById: Map<string, string>,
  now: number,
): CallOrderInfo[] {
  const channelNameById = new Map(channels.map((channel) => [channel.id, channel.name]));
  const productNameBySku = new Map(products.map((product) => [product.sku, product.name]));
  return orders.map((order) => {
    const info = describeOrderForCall(
      order,
      order.channelId === null ? "-" : (channelNameById.get(order.channelId) ?? "-"),
      productNameBySku,
      now,
    );
    return {
      id: order.id,
      customer: order.customer,
      phone: order.phone,
      address: joinAddressParts(order),
      addressTrust: order.addressTrust,
      total: order.total,
      deadline: info.deadline,
      eta: info.eta,
      etaMinutes: info.etaMinutes,
      reason: routedReasonById.get(order.id) ?? info.reason,
      suggestion: info.suggestion,
      product: info.product,
      channel: info.channel,
      state: order.state,
    };
  });
}

// Đơn nên ưu tiên gọi, giống quy tắc bảng SLA ở màn Tổng quan: đơn chưa kết
// thúc mà mốc giao đã qua hoặc trong 24 giờ tới, hoặc địa chỉ tin cậy thấp,
// hoặc đang lỗi phân tách (address.splitError có giá trị), hoặc đang ở
// Chờ chia (đã chuyển sang hàng chờ CSKH). Đơn chưa tách địa chỉ (tin cậy
// null, không có splitError) thì không phải ứng viên: tách địa chỉ là việc
// bấm nút Tách, không cần gọi điện. Phải khớp đúng toPriorityRow ở
// services/api/src/ai-assignments/telesale-priority.ts. Đơn vừa gọi xong
// (nhật ký gần nhất có kết quả không phải 'Hẹn gọi lại') thì đánh hoàn
// thành, không nhảy lại: phải khớp đúng doneOrderIds ở cùng file đó.
// Chuyển từ màn Telesale cũ sang khi gộp 2 màn thành 1 màn Chăm sóc khách hàng.
function buildPriorityRows(
  orders: ApiOrder[],
  channels: ApiChannel[],
  products: ApiInventoryItem[],
  logs: ApiCallLog[],
  now: number,
): PriorityRow[] {
  const channelNameById = new Map(channels.map((channel) => [channel.id, channel.name]));
  const productNameBySku = new Map(products.map((product) => [product.sku, product.name]));
  const rows: PriorityRow[] = [];
  // Kết quả gọi gần nhất của mỗi đơn (mới nhất theo createdAt, hòa thì
  // id lớn hơn lên trước, giống buildHistoryRows bên dưới).
  const latestResultByOrder = new Map<string, ApiCallLog["result"]>();
  const sortedLogs = [...logs].sort(
    (a, b) =>
      Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
      b.id.localeCompare(a.id),
  );
  for (const log of sortedLogs) {
    if (!latestResultByOrder.has(log.orderId)) {
      latestResultByOrder.set(log.orderId, log.result);
    }
  }

  for (const order of orders) {
    if (TERMINAL_STATES.includes(order.state)) continue;
    const latestResult = latestResultByOrder.get(order.id);
    if (latestResult !== undefined && latestResult !== "Hẹn gọi lại") continue;
    const info = describeOrderForCall(
      order,
      order.channelId === null ? "-" : (channelNameById.get(order.channelId) ?? "-"),
      productNameBySku,
      now,
    );
    if (!info.withinSlaWindow && !info.lowTrust && !info.splitError && !info.routed) continue;

    rows.push({
      id: order.id,
      channel: info.channel,
      customer: order.customer,
      phone: order.phone ?? "-",
      deadline: info.deadline,
      product: info.product,
      eta: info.eta,
      etaMinutes: info.etaMinutes,
      suggestion: info.suggestion,
      reason: info.reason,
    });
  }

  // Mốc giao tăng dần: đơn quá hạn lên trước, đơn không có mốc xuống cuối.
  rows.sort((a, b) => {
    if (a.etaMinutes === null && b.etaMinutes === null) return 0;
    if (a.etaMinutes === null) return 1;
    if (b.etaMinutes === null) return -1;
    return a.etaMinutes - b.etaMinutes;
  });
  return rows;
}

// Lịch sử liên hệ gần đây từ nhật ký cuộc gọi thật: mỗi CallLog nối
// với đơn của nó để lấy tên khách, nối tiếp với kênh của đơn để lấy tên
// kênh. Log không nối được đơn (đơn không bao giờ bị xóa nên thực tế
// không xảy ra) hoặc không nối được kênh thì bỏ qua. Mới nhất lên trước.
function buildHistoryRows(
  logs: ApiCallLog[],
  orders: ApiOrder[],
  channels: ApiChannel[],
): ContactHistoryRow[] {
  const orderById = new Map(orders.map((order) => [order.id, order]));
  const channelNameById = new Map(
    channels.map((channel) => [channel.id, channel.name]),
  );
  const rows: ContactHistoryRow[] = [];
  const sorted = [...logs].sort(
    (a, b) =>
      Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
      b.id.localeCompare(a.id),
  );
  for (const log of sorted) {
    const order = orderById.get(log.orderId);
    if (order === undefined) continue;
    const channelName =
      order.channelId === null
        ? undefined
        : channelNameById.get(order.channelId);
    if (
      channelName !== "Nhắn tin" &&
      channelName !== "Tự đặt trên website" &&
      channelName !== "Trực tiếp tại cửa hàng"
    ) {
      continue;
    }
    const adjustmentText = callOrderActionText(
      log.orderAction,
      log.orderActionDetail,
      log.cancelApprovalId,
    );
    const noteParts = [
      ...(log.note !== null && log.note !== "" ? [log.note] : []),
      ...(adjustmentText !== null ? [adjustmentText] : []),
    ];
    rows.push({
      time: formatDeadline(log.createdAt),
      orderId: log.orderId,
      customer: order.customer,
      phone: order.phone ?? "-",
      channel: channelName as TicketChannel,
      result: log.result,
      caller: log.caller,
      durationSeconds: log.durationSeconds,
      // Ghi chú kèm điều chỉnh đơn theo kết quả gọi (nếu có), để lịch
      // sử thấy được đơn đã đổi gì sau cuộc gọi đó.
      note: noteParts.join(" · ") || "—",
    });
  }
  return rows;
}

export default async function CskhPage() {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }

  if (!canAccessScreen("/customer-care", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Chăm sóc khách hàng" />;
  }

  // CSKH thuần: có vai chăm sóc khách hàng nhưng không kiêm Điều phối
  // viên hay Quản trị viên (cùng định nghĩa isCskhOnly ở client).
  // Người này chỉ thấy cuộc gọi của chính mình trong Lịch sử liên hệ;
  // Điều phối viên, Quản lý và Quản trị viên vẫn thấy toàn bộ.
  const isCskhOnly =
    session.roles.includes("Nhân viên chăm sóc khách hàng") &&
    !session.roles.includes("Điều phối viên") &&
    !session.roles.includes("Quản trị viên");

  let returnChannels: ReturnChannelStat[] = [];
  let pendingReturns: number | null = null;
  let returnsError: ReturnsError | null = null;
  try {
    const [returns, orders, channels] = await Promise.all([
      fetchList<ApiReturn>("/returns"),
      fetchList<ApiOrder>("/orders"),
      fetchList<ApiChannel>("/channels"),
    ]);
    returnChannels = buildReturnChannels(returns, orders, channels);
    pendingReturns = returns.filter(
      (ret) => ret.status === "Chờ xử lý",
    ).length;
  } catch (error) {
    // Panel hoàn hàng là dữ liệu phụ: lỗi tải thì chỉ báo lỗi ở panel,
    // mục yêu cầu hỗ trợ và mục Cuộc gọi vẫn hiện như thường.
    returnsError =
      error instanceof ApiError && error.status === 401
        ? "unauthorized"
        : "load-failed";
  }

  // Ticket và KPI ticket là dữ liệu chính của màn, lấy riêng thành 1
  // khối: lỗi tải thì chỉ báo lỗi ở mục yêu cầu hỗ trợ, panel hoàn hàng
  // và mục Cuộc gọi vẫn hiện như thường. Giờ cập nhật ISO của API đổi
  // sang HH:MM giờ Việt Nam để khớp cột "Cập nhật" của bảng đóng băng.
  let tickets: TicketRow[] = [];
  let ticketKpis: ApiTicketKpis | null = null;
  let ticketsError: TicketsError | null = null;
  try {
    const [apiTickets, kpis] = await Promise.all([
      fetchList<ApiTicket>("/tickets"),
      fetchObject<ApiTicketKpis>("/tickets/kpis"),
    ]);
    tickets = apiTickets.map((ticket) => ({
      id: ticket.id,
      customer: ticket.customer,
      orderId: ticket.orderId,
      type: ticket.type,
      channel: ticket.channel,
      content: ticket.content,
      status: ticket.status,
      handler: ticket.handler,
      updated: formatDeadlineTime(ticket.updatedAt) || "-",
      needsCall: ticket.needsCall,
    }));
    ticketKpis = kpis;
  } catch (error) {
    ticketsError =
      error instanceof ApiError && error.status === 401
        ? "unauthorized"
        : "load-failed";
  }

  // Cuộc gọi là dữ liệu phụ riêng: lỗi tải thì chỉ báo lỗi ở mục Cuộc
  // gọi, phần yêu cầu hỗ trợ và panel hoàn hàng vẫn hiện như thường.
  // Lấy riêng đơn/kênh/tồn kho ở khối này để lỗi ở đây không làm hỏng
  // panel hoàn hàng ở khối trên.
  let priorityRows: PriorityRow[] = [];
  let telesaleAssignments: ApiAssignment[] = [];
  let callLogs: ApiCallLog[] = [];
  let historyRows: ContactHistoryRow[] = [];
  let routedOrders: RoutedOrder[] = [];
  let orderInfo: CallOrderInfo[] = [];
  let callsError: CallsError | null = null;
  try {
    const [orders, channels, products, assignments, logs] = await Promise.all([
      fetchList<ApiOrder>("/orders"),
      fetchList<ApiChannel>("/channels"),
      fetchList<ApiInventoryItem>("/inventory"),
      fetchList<ApiAssignment>("/assignments?kind=telesale"),
      fetchList<ApiCallLog>("/call-logs"),
    ]);
    priorityRows = buildPriorityRows(orders, channels, products, logs, Date.now());
    telesaleAssignments = assignments.filter((item) => item.kind === "telesale");
    callLogs = logs;
    // Lịch sử chỉ gồm cuộc gọi của chính người đăng nhập khi là CSKH
    // thuần; các vai khác vẫn thấy toàn bộ. Phần "Đã xử lý" trong tab
    // "Tất cả cuộc gọi" dựng từ cùng historyRows nên cũng đúng theo
    // role. callLogs giữ nguyên toàn bộ để nhãn phân đơn, số liệu đội
    // và bảng nhân viên (chỉ các vai giám sát mới thấy các mục đó) vẫn
    // tính đủ.
    const historyLogs = isCskhOnly
      ? logs.filter((log) => log.caller === session.username)
      : logs;
    historyRows = buildHistoryRows(historyLogs, orders, channels);
    // Cờ hạn chế đang hoạt động, để ghi rõ lý do đơn vào hàng chờ:
    // Điều phối viên cũng đọc được cờ (quyền đọc mở ở cấp method
    // trong restricted-flag.controller.ts); lỗi thì bỏ qua, lý do mặc
    // định là lỗi phân tách.
    let restrictedFlags: ApiRestrictedFlagDetail[] = [];
    try {
      restrictedFlags =
        await fetchList<ApiRestrictedFlagDetail>("/restricted-flags");
    } catch {
      restrictedFlags = [];
    }
    const restrictionNoteByOrder = new Map(
      restrictedFlags
        .filter((flag) => flag.status === "Hạn chế")
        .map((flag) => [
          flag.orderId,
          `Khách hạn chế: hoàn ${flag.stats.returnTotal}% (${flag.stats.returnCount}/${flag.stats.ordersTotal} đơn), không nhận ${flag.stats.notReceivedTotal}%`,
        ]),
    );
    // Đơn lỗi tách đã chuyển sang hàng chờ CSKH: Điều phối viên chia
    // tay cho nhân viên CSKH cụ thể ở mục Chờ chia trong tab Phân chia
    // đơn (mục này tự lọc bỏ đơn đã có phân đơn đang hoạt động). Đơn của
    // khách vừa vào danh sách hạn chế cũng vào đây khi duyệt hạn chế.
    // Đơn đã kết thúc thì không còn ở hàng chờ nữa.
    routedOrders = orders
      .filter(
        (order) =>
          order.routedToCskhAt !== null &&
          !TERMINAL_STATES.includes(order.state),
      )
      .map((order) => ({
        id: order.id,
        customer: order.customer,
        phone: order.phone,
        routedToCskhAt: order.routedToCskhAt as string,
        reason:
          restrictionNoteByOrder.get(order.id) ?? "Lỗi phân tách",
      }));
    // Thông tin đầy đủ của mọi đơn để hiện trong dòng việc của CSKH
    // (kể cả đơn chia tay không nằm trong danh sách ưu tiên): lý do
    // vào hàng chờ thắng lý do ưu tiên khi đơn có cả hai.
    orderInfo = buildCallOrderInfo(
      orders,
      channels,
      products,
      new Map(
        routedOrders
          .filter((row) => row.reason !== null)
          .map((row) => [row.id, row.reason as string]),
      ),
      Date.now(),
    );
  } catch (error) {
    callsError =
      error instanceof ApiError && error.status === 401
        ? "unauthorized"
        : "load-failed";
  }

  // Trạng thái nhận cuộc gọi của chính người mở màn (chỉ CSKH mới có):
  // lỗi tải thì để null, client mặc định 'Sẵn sàng'.
  let initialAgentStatus: CskhAgentStatus | null = null;
  if (session.roles.includes("Nhân viên chăm sóc khách hàng")) {
    try {
      initialAgentStatus =
        await fetchObject<CskhAgentStatus>("/cskh-agent-status");
    } catch {
      initialAgentStatus = null;
    }
  }

  // Thống kê cuộc gọi hôm nay (theo ngày hiện tại của hệ thống): tải
  // riêng khỏi khối cuộc gọi, lỗi tải chỉ báo lỗi ở khối thống kê, mục
  // cuộc gọi vẫn hiện như thường. Mặc định là hôm nay, đổi ngày khác
  // thì client tự gọi /api/call-stats?date=... để tải lại.
  let callStats: ApiCallStats | null = null;
  let callStatsError: CallStatsError | null = null;
  try {
    callStats = await fetchObject<ApiCallStats>("/call-stats");
  } catch (error) {
    callStatsError =
      error instanceof ApiError && error.status === 401
        ? "unauthorized"
        : "load-failed";
  }

  return (
    <CskhClient
      tickets={tickets}
      ticketKpis={ticketKpis}
      ticketsError={ticketsError}
      returnChannels={returnChannels}
      pendingReturns={pendingReturns}
      returnsError={returnsError}
      priorityRows={priorityRows}
      orderInfo={orderInfo}
      assignments={telesaleAssignments}
      callLogs={callLogs}
      historyRows={historyRows}
      routedOrders={routedOrders}
      callsError={callsError}
      callStats={callStats}
      callStatsError={callStatsError}
      username={session.username}
      roles={session.roles}
      initialAgentStatus={initialAgentStatus}
    />
  );
}
