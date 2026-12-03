"use client";

// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "../../components/ui/Modal";
import { Pagination } from "../../components/ui/Pagination";
import { Table, type TableColumn } from "../../components/ui/Table";
import {
  APPROVAL_TICKET_TYPES,
  CSKH_KPIS,
  TICKET_CHANNELS,
  TICKET_STATUSES,
  TICKET_STATUS_PILL,
  TICKET_TYPES,
  type ContactHistoryRow,
  type TicketChannel,
  type TicketRow,
  type TicketStatus,
  type TicketType,
} from "../../data/cskh";
import { trustLevel, trustTextClass } from "../../data/address-split";
import { formatMoney } from "../../data/orders";
import { isUrgentEta } from "../../data/telesale";
import {
  CALL_ORDER_ACTIONS,
  DEMO_CSKH_ACCOUNTS,
  callOrderActionText,
  type ApiAssignment,
  type ApiCallLog,
  type ApiCallStats,
  type ApiNextCall,
  type ApiTicketKpis,
  type AssignmentStatus,
  type CallOrderAction,
  type CallOrderInfo,
  type CallResult,
  type CallStatsAgentRow,
  type CallStatsError,
  type CallsError,
  type CreateCallLogResponse,
  type CskhAgentStatus,
  type CskhAgentStatusValue,
  type PriorityRow,
  type ReturnChannelStat,
  type ReturnsError,
  type RoutedOrder,
  type TicketsError,
} from "./customer-care-types";

interface CskhClientProps {
  tickets: TicketRow[];
  ticketKpis: ApiTicketKpis | null;
  ticketsError: TicketsError | null;
  returnChannels: ReturnChannelStat[];
  pendingReturns: number | null;
  returnsError: ReturnsError | null;
  priorityRows: PriorityRow[];
  // Thông tin đầy đủ của mọi đơn, tra cứu theo mã đơn để hiện trong
  // dòng việc và thẻ cuộc gọi tiếp theo.
  orderInfo: CallOrderInfo[];
  assignments: ApiAssignment[];
  callLogs: ApiCallLog[];
  historyRows: ContactHistoryRow[];
  routedOrders: RoutedOrder[];
  callsError: CallsError | null;
  // Thống kê cuộc gọi hôm nay tính sẵn ở server (null khi tải lỗi,
  // lỗi đi kèm ở callStatsError để chỉ báo lỗi ở khối thống kê).
  callStats: ApiCallStats | null;
  callStatsError: CallStatsError | null;
  username: string;
  roles: string[];
  // Trạng thái nhận cuộc gọi lúc mở màn (server); null khi không tải
  // được hoặc người xem không phải CSKH.
  initialAgentStatus: CskhAgentStatus | null;
}

const PAGE_SIZE = 6;

// Trạng thái kế tiếp khi đổi trạng thái ticket luồng cũ: chỉ đi xuôi 1
// bước, không nhảy cóc, không quay lại trạng thái trước. Ticket ở hàng
// chờ duyệt (Chờ duyệt/Đã duyệt/Từ chối) không có trạng thái kế tiếp ở
// đây mà dùng duyệt/từ chối/áp ở màn Hàng chờ duyệt ticket.
type LegacyTicketStatus = "Mới" | "Đang xử lý" | "Chờ khách";
const NEXT_TICKET_STATUS: Record<LegacyTicketStatus, TicketStatus> = {
  "Mới": "Đang xử lý",
  "Đang xử lý": "Chờ khách",
  "Chờ khách": "Đã đóng",
};

function nextTicketStatus(status: TicketStatus): TicketStatus | null {
  if (
    status === "Mới" ||
    status === "Đang xử lý" ||
    status === "Chờ khách"
  ) {
    return NEXT_TICKET_STATUS[status];
  }
  return null;
}

const ticketColumns: TableColumn<TicketRow>[] = [
  { key: "id", header: "Mã YC", render: (row) => <span className="font-medium text-gray-900">{row.id}</span>, cellClassName: "w-[100px]" },
  { key: "customer", header: "Khách hàng", render: (row) => row.customer, cellClassName: "w-[110px]" },
  { key: "orderId", header: "Mã đơn", render: (row) => row.orderId, cellClassName: "w-[100px]" },
  { key: "type", header: "Loại yêu cầu", render: (row) => row.type, cellClassName: "w-[150px]" },
  { key: "channel", header: "Kênh", render: (row) => row.channel, cellClassName: "w-[80px]" },
  { key: "content", header: "Nội dung", render: (row) => row.content, cellClassName: "w-[220px] !whitespace-normal" },
  {
    key: "status",
    header: "Trạng thái",
    render: (row) => (
      <span className={`inline-flex h-[22px] items-center rounded-full px-[10px] text-xs font-medium ${TICKET_STATUS_PILL[row.status]}`}>
        {row.status}
      </span>
    ),
    cellClassName: "w-[140px]",
  },
  { key: "handler", header: "Người xử lý", render: (row) => row.handler, cellClassName: "w-[120px]" },
  { key: "updated", header: "Cập nhật", render: (row) => row.updated, cellClassName: "w-[140px]" },
];

const historyColumns: TableColumn<ContactHistoryRow>[] = [
  { key: "time", header: "Thời gian", render: (row) => row.time, cellClassName: "w-[130px]" },
  { key: "orderId", header: "Mã đơn", render: (row) => <span className="font-medium text-gray-900">{row.orderId}</span>, cellClassName: "w-[109px]" },
  { key: "customer", header: "Khách hàng", render: (row) => row.customer, cellClassName: "w-[140px]" },
  { key: "phone", header: "SĐT", render: (row) => row.phone, cellClassName: "w-[120px]" },
  { key: "channel", header: "Kênh", render: (row) => row.channel, cellClassName: "w-[130px]" },
  { key: "caller", header: "Người gọi", render: (row) => row.caller, cellClassName: "w-[150px]" },
  { key: "durationSeconds", header: "Thời lượng (giây)", render: (row) => row.durationSeconds, cellClassName: "w-[120px]" },
  { key: "result", header: "Kết quả", render: (row) => row.result, cellClassName: "w-[140px]" },
  { key: "note", header: "Ghi chú", render: (row) => row.note, cellClassName: "w-[420px] !whitespace-normal" },
];

// Mục Cuộc gọi: 7 dòng 1 trang, giống bảng đơn ưu tiên ở màn Telesale cũ.
const CALL_PAGE_SIZE = 7;

// Tài khoản mặc định khi điều phối viên chia đơn mà chưa chọn ai.
const DEFAULT_ASSIGNEE = DEMO_CSKH_ACCOUNTS[0] ?? "demo.customer-service";

// Ngày "DD/MM/YYYY" giờ Việt Nam của 1 thời điểm ISO, sai thì "".
function vnDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

// Thời điểm ISO có phải hôm nay theo giờ Việt Nam không.
function isTodayVn(iso: string): boolean {
  const day = vnDay(iso);
  return day !== "" && day === vnDay(new Date().toISOString());
}

// Giờ gọi "DD/MM HH:mm" giờ Việt Nam, sai thì "-".
function formatCallTimeVn(iso: string | undefined): string {
  if (iso === undefined) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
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
  return `${get("day")}/${get("month")} ${get("hour")}:${get("minute")}`;
}

const MY_STATUS_PILL: Record<AssignmentStatus, string> = {
  "Chờ xử lý": "bg-amber-50 text-amber-800",
  "Đang xử lý": "bg-green-50 text-green-700",
  "Hoàn thành": "bg-blue-50 text-blue-700",
  "Đã hủy": "bg-gray-50 text-gray-700",
};

// Trạng thái của 1 dòng trong danh sách hợp nhất "Tất cả cuộc gọi":
// chờ gọi (đơn ưu tiên chưa có phân đơn đang hoạt động), chờ chia
// (đơn đã chuyển vào hàng chờ mà chưa có phân đơn đang hoạt động),
// đã xử lý (cuộc gọi đã ghi).
type AllCallsStatus = "Chưa gọi" | "Chờ chia" | "Đã xử lý";

interface AllCallsRow {
  key: string;
  orderId: string;
  customer: string;
  phone: string;
  channel: string;
  product: string;
  deadline: string;
  eta: string;
  // Chỉ để sắp xếp dòng chờ gọi (quá hạn lên trước), không hiện cột.
  etaMinutes: number | null;
  reason: string;
  suggestion: string;
  status: AllCallsStatus;
  // Dòng đã xử lý: giờ gọi "DD/MM HH:mm", người gọi, kết quả. Dòng
  // chờ gọi thì 3 cột này là "-".
  calledAt: string;
  caller: string;
  result: string;
}

const ALL_CALLS_STATUS_PILL: Record<AllCallsStatus, string> = {
  "Chưa gọi": "bg-amber-50 text-amber-800",
  "Chờ chia": "bg-red-50 text-red-700",
  "Đã xử lý": "bg-green-50 text-green-700",
};

// 1 dòng bảng nhân viên: số liệu tính từ phân đơn và nhật ký cuộc gọi,
// nhân viên chỉ xuất hiện khi đã được giao đơn hoặc đã ghi cuộc gọi.
// noAnswer/callback chỉ đếm đúng, chưa hiện cột riêng.
interface StaffRow {
  name: string;
  assigned: number;
  completed: number;
  success: number;
  failed: number;
  noAnswer: number;
  callback: number;
  avgSeconds: number;
}

const staffColumns: TableColumn<StaffRow>[] = [
  { key: "name", header: "Nhân viên", render: (row) => <span className="font-medium text-gray-900">{row.name}</span>, cellClassName: "w-[200px]" },
  { key: "assigned", header: "Được giao", render: (row) => row.assigned, cellClassName: "w-[110px]" },
  { key: "completed", header: "Hoàn thành", render: (row) => row.completed, cellClassName: "w-[120px]" },
  { key: "success", header: "Thành công", render: (row) => row.success, cellClassName: "w-[120px]" },
  { key: "failed", header: "Thất bại", render: (row) => row.failed, cellClassName: "w-[110px]" },
  { key: "avgSeconds", header: "Thời gian TB (giây)", render: (row) => row.avgSeconds, cellClassName: "w-[170px]" },
];

export default function CskhPage({
  tickets,
  ticketKpis,
  ticketsError,
  returnChannels,
  pendingReturns,
  returnsError,
  priorityRows,
  orderInfo,
  assignments,
  callLogs,
  historyRows,
  routedOrders,
  callsError,
  callStats: initialCallStats,
  callStatsError,
  username,
  roles,
  initialAgentStatus,
}: CskhClientProps) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [channelFilter, setChannelFilter] = useState("");
  const [callOnly, setCallOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [formCustomer, setFormCustomer] = useState("");
  const [formOrderId, setFormOrderId] = useState("");
  const [formType, setFormType] = useState<TicketType>("Hủy đơn");
  const [formChannel, setFormChannel] = useState<TicketChannel>("Chat");
  const [formContent, setFormContent] = useState("");
  // Lỗi và trạng thái bận của thao tác ticket (tạo mới, đổi trạng thái).
  const [ticketFormError, setTicketFormError] = useState("");
  const [ticketErrorText, setTicketErrorText] = useState("");
  const [busyTicket, setBusyTicket] = useState<string | null>(null);
  const tableRef = useRef<HTMLDivElement>(null);

  const bannerCounts = useMemo(
    () => ({
      late: tickets.filter((row) => row.type === "Giao trễ").length,
      toCall: tickets.filter((row) => row.needsCall).length,
    }),
    [tickets],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((row) => {
      if (callOnly && !row.needsCall) return false;
      if (typeFilter && row.type !== typeFilter) return false;
      if (statusFilter && row.status !== statusFilter) return false;
      if (channelFilter && row.channel !== channelFilter) return false;
      if (q && ![row.id, row.customer, row.orderId, row.content].some((v) => v.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [tickets, search, typeFilter, statusFilter, channelFilter, callOnly]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // 4 thẻ đầu lấy số ticket từ API; thẻ "Hoàn / trả chờ xử lý" lấy số
  // trả hàng chờ xử lý từ API. Tải lỗi thì thẻ đó hiện dấu gạch ngang.
  const ticketKpiByLabel: Record<string, number> = {
    "Yêu cầu mới": ticketKpis?.newRequests ?? 0,
    "Đang xử lý": ticketKpis?.inProgress ?? 0,
    "Chờ khách phản hồi": ticketKpis?.waitingCustomer ?? 0,
    "Đã đóng hôm nay": ticketKpis?.closedToday ?? 0,
  };
  const kpis = CSKH_KPIS.map((kpi) => {
    if (kpi.label === "Hoàn / trả chờ xử lý") {
      return { ...kpi, value: pendingReturns === null ? "–" : pendingReturns };
    }
    return {
      ...kpi,
      value: ticketKpis === null ? "–" : (ticketKpiByLabel[kpi.label] ?? 0),
    };
  });

  // Tổng panel hoàn hàng theo kênh, tính từ các dòng theo kênh để tiêu
  // đề khớp với tổng các dòng.
  const totalReturns = returnChannels.reduce((sum, row) => sum + row.returns, 0);
  const totalOrders = returnChannels.reduce((sum, row) => sum + row.orders, 0);
  const totalPercent =
    totalOrders === 0 ? 0 : Math.round((totalReturns / totalOrders) * 100);
  const overThreshold = returnChannels.filter((row) => row.percent >= 18);
  const warningNote =
    overThreshold.length > 0
      ? `Kênh ${overThreshold.map((row) => row.channel).join(", ")} vượt ngưỡng cảnh báo. Đã chuyển quản lý xem xét. Hệ thống không tự dừng nhận đơn, không tự thay đổi kênh bán.`
      : "Chưa có kênh nào vượt ngưỡng cảnh báo.";

  const resetFilters = () => {
    setSearch("");
    setTypeFilter("");
    setStatusFilter("");
    setChannelFilter("");
    setCallOnly(false);
    setPage(1);
  };

  const showCallList = () => {
    setCallOnly(true);
    setPage(1);
    tableRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const openForm = () => {
    setFormCustomer("");
    setFormOrderId("");
    setFormType("Hủy đơn");
    setFormChannel("Chat");
    setFormContent("");
    setTicketFormError("");
    setFormOpen(true);
  };

  // Tạo ticket hủy/hoàn mới qua API rồi tải lại dữ liệu server; ticket
  // mới vào thẳng hàng chờ duyệt (trạng thái "Chờ duyệt"), chưa gán
  // người xử lý, hiện đầu bảng. Lỗi hiện message của API trong form.
  const submitTicket = async () => {
    if (!formCustomer.trim() || !formOrderId.trim() || !formContent.trim()) return;
    setBusyTicket("create");
    setTicketFormError("");
    try {
      const response = await fetch("/api/tickets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customer: formCustomer.trim(),
          orderId: formOrderId.trim(),
          type: formType,
          channel: formChannel,
          content: formContent.trim(),
        }),
      });
      if (!response.ok) {
        const data: unknown = await response.json().catch(() => null);
        const message = (data as { message?: unknown } | null)?.message;
        setTicketFormError(
          typeof message === "string" && message !== ""
            ? message
            : `Tạo yêu cầu lỗi (${response.status}).`,
        );
        return;
      }
      setPage(1);
      setFormOpen(false);
      router.refresh();
    } catch {
      setTicketFormError("Không gọi được máy chủ, thử lại sau.");
    } finally {
      setBusyTicket(null);
    }
  };

  // ---- Mục Cuộc gọi (gộp từ màn Telesale cũ) ----
  const isDispatcher = roles.includes("Điều phối viên");
  const isCskh = roles.includes("Nhân viên chăm sóc khách hàng");
  const isAdmin = roles.includes("Quản trị viên");
  const isCskhOnly = isCskh && !isDispatcher && !isAdmin;
  // CSKH thuần (không kiêm Điều phối viên/Quản trị viên) chỉ thấy
  // "Công việc của tôi" và "Lịch sử cuộc gọi"; Điều phối viên và Quản
  // trị viên giữ nguyên toàn bộ màn như cũ.
  // Ghi ticket (tạo mới, đổi trạng thái): chỉ CSKH, Quản lý và Quản trị
  // viên; điều phối viên chỉ xem bảng ticket để chia đơn gọi điện.
  const canWriteTicket =
    isCskh || roles.includes("Quản lý") || roles.includes("Quản trị viên");

  const [assignTo, setAssignTo] = useState<Record<string, string>>({});
  const [callsErrorText, setCallsErrorText] = useState("");
  const [busyCall, setBusyCall] = useState<string | null>(null);
  // Thẻ "Cuộc gọi tiếp theo" do AI gợi ý: hiện sau khi ghi kết quả 1 cuộc
  // gọi xong (tự nhảy). null là chưa có gợi ý nào đang hiện.
  const [nextCall, setNextCall] = useState<ApiNextCall | null>(null);
  const [nextCallBusy, setNextCallBusy] = useState(false);
  const [nextCallDone, setNextCallDone] = useState("");
  // Trạng thái nhận cuộc gọi trên server, thay cho cờ tạm dừng local
  // trước đây: lấy lúc mở màn, đổi bằng 3 nút bên dưới, máy tự chuyển
  // sang 'Đang gọi' khi bắt đầu gọi và về 'Sẵn sàng' khi ghi kết quả.
  // Chưa tải được thì mặc định 'Sẵn sàng'.
  const [agentStatus, setAgentStatus] =
    useState<CskhAgentStatusValue>(initialAgentStatus?.status ?? "Sẵn sàng");
  const [agentBusy, setAgentBusy] = useState(false);

  // Gửi thao tác cuộc gọi (chia đơn, bắt đầu gọi, ghi kết quả) qua route
  // nội bộ; lỗi hiện message của API, xong thì tải lại dữ liệu server.
  // Ẩn/hiện theo vai chỉ là tiện ích giao diện; API kiểm tra lại vai trò
  // và trạng thái ở mỗi thao tác. Trả về body JSON khi thành công (để
  // form ghi kết quả đọc điều chỉnh đã áp dụng), null khi lỗi.
  const postCall = async (path: string, body: unknown, action: string) => {
    setBusyCall(action);
    setCallsErrorText("");
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const data: unknown = await response.json().catch(() => null);
        const message = (data as { message?: unknown } | null)?.message;
        setCallsErrorText(
          typeof message === "string" && message !== ""
            ? message
            : `Thao tác cuộc gọi lỗi (${response.status}).`,
        );
        return null;
      }
      router.refresh();
      return (await response.json().catch(() => null)) as unknown;
    } catch {
      setCallsErrorText("Không gọi được máy chủ, thử lại sau.");
      return null;
    } finally {
      setBusyCall(null);
    }
  };

  // Lấy cuộc gọi tiếp theo do AI gợi ý cho chính người đang đăng nhập.
  // Hết đơn ưu tiên thì hiện thông báo hết đơn, không báo lỗi. Bọc
  // useCallback để effect tự gán lúc mở màn không chạy lại mỗi lần render.
  const fetchNextCall = useCallback(async () => {
    setNextCallBusy(true);
    setNextCallDone("");
    try {
      const response = await fetch("/api/ai-assignments/telesale/next", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!response.ok) {
        const data: unknown = await response.json().catch(() => null);
        const message = (data as { message?: unknown } | null)?.message;
        setCallsErrorText(
          typeof message === "string" && message !== ""
            ? message
            : `Không lấy được cuộc gọi tiếp theo (${response.status}).`,
        );
        return;
      }
      const data = (await response.json()) as ApiNextCall;
      if (data.assignment === null) {
        setNextCall(null);
        setNextCallDone(data.reason);
        return;
      }
      setNextCall(data);
      router.refresh();
    } catch {
      setCallsErrorText("Không gọi được máy chủ, thử lại sau.");
    } finally {
      setNextCallBusy(false);
    }
  }, [router]);

  // Phân đơn đang hoạt động theo đơn (telesale): 1 đơn tối đa 1 phân đơn
  // đang hoạt động. Phân đơn đã hoàn thành/hủy thì đơn được chia lại.
  const activeAssignmentByOrder = useMemo(() => {
    const map = new Map<string, ApiAssignment>();
    for (const item of assignments) {
      if (item.kind !== "telesale") continue;
      if (item.status === "Chờ xử lý" || item.status === "Đang xử lý") {
        map.set(item.orderId, item);
      }
    }
    return map;
  }, [assignments]);

  // Phân đơn telesale mới nhất theo đơn, để hiện trạng thái phân đơn và
  // kết quả cuộc gọi đã ghi (hoàn thành) hoặc lý do hủy.
  const latestAssignmentByOrder = useMemo(() => {
    const map = new Map<string, ApiAssignment>();
    for (const item of assignments) {
      if (item.kind !== "telesale") continue;
      const current = map.get(item.orderId);
      if (!current || item.updatedAt > current.updatedAt) {
        map.set(item.orderId, item);
      }
    }
    return map;
  }, [assignments]);

  const callLogByAssignment = useMemo(
    () => new Map(callLogs.map((log) => [log.assignmentId, log])),
    [callLogs],
  );

  const ASSIGN_STATUS_PILL: Record<string, string> = {
    "Đã chia": "bg-gray-100 text-gray-700",
    "Đang gọi": "bg-green-50 text-green-700",
    "Thành công": "bg-green-50 text-green-700",
    "Thất bại": "bg-red-50 text-red-700",
    "Không nghe máy": "bg-amber-50 text-amber-800",
    "Hẹn gọi lại": "bg-blue-50 text-blue-700",
    "Đã hủy": "bg-gray-50 text-gray-700",
  };

  // Nhãn trạng thái phân đơn của 1 dòng ưu tiên: chưa chia, đã chia,
  // đang gọi, kết quả cuộc gọi khi hoàn thành, đã hủy.
  const assignmentLabel = (row: PriorityRow): string => {
    const item = latestAssignmentByOrder.get(row.id);
    if (!item) return "Chưa chia";
    if (item.status === "Chờ xử lý") return "Đã chia";
    if (item.status === "Đang xử lý") return "Đang gọi";
    if (item.status === "Hoàn thành") {
      return callLogByAssignment.get(item.id)?.result ?? "Hoàn thành";
    }
    return "Đã hủy";
  };

  // Số liệu cả đội tính từ nhật ký cuộc gọi, không có cuộc gọi nào thì 0.
  // Thành công chỉ tính 'Thành công', Thất bại chỉ tính 'Thất bại'
  // (không trừ phần còn lại, vì còn 'Không nghe máy' và 'Hẹn gọi lại').
  const teamStats = useMemo(() => {
    const total = callLogs.length;
    const success = callLogs.filter((log) => log.result === "Thành công").length;
    const failed = callLogs.filter((log) => log.result === "Thất bại").length;
    const noAnswer = callLogs.filter((log) => log.result === "Không nghe máy").length;
    const callback = callLogs.filter((log) => log.result === "Hẹn gọi lại").length;
    const totalSeconds = callLogs.reduce((sum, log) => sum + log.durationSeconds, 0);
    return {
      total,
      success,
      failed,
      noAnswer,
      callback,
      rate: total === 0 ? 0 : Math.round((success / total) * 100),
      avgSeconds: total === 0 ? 0 : Math.round(totalSeconds / total),
    };
  }, [callLogs]);

  // Bảng nhân viên tính từ phân đơn + nhật ký cuộc gọi, gom theo tài
  // khoản: người được giao, người gọi. Nhân viên chưa có phân đơn và
  // chưa ghi cuộc gọi thì không xuất hiện.
  const staffRows: StaffRow[] = useMemo(() => {
    const byUser = new Map<
      string,
      { assigned: number; completed: number; success: number; failed: number; noAnswer: number; callback: number; seconds: number; calls: number }
    >();
    const ensure = (name: string) => {
      let row = byUser.get(name);
      if (!row) {
        row = { assigned: 0, completed: 0, success: 0, failed: 0, noAnswer: 0, callback: 0, seconds: 0, calls: 0 };
        byUser.set(name, row);
      }
      return row;
    };
    for (const item of assignments) {
      if (item.kind !== "telesale") continue;
      const row = ensure(item.assignedTo);
      row.assigned += 1;
      if (item.status === "Hoàn thành") row.completed += 1;
    }
    for (const log of callLogs) {
      const row = ensure(log.caller);
      row.calls += 1;
      row.seconds += log.durationSeconds;
      if (log.result === "Thành công") row.success += 1;
      else if (log.result === "Thất bại") row.failed += 1;
      else if (log.result === "Không nghe máy") row.noAnswer += 1;
      else if (log.result === "Hẹn gọi lại") row.callback += 1;
    }
    return Array.from(byUser.entries())
      .map(([name, row]) => ({
        name,
        assigned: row.assigned,
        completed: row.completed,
        success: row.success,
        failed: row.failed,
        noAnswer: row.noAnswer,
        callback: row.callback,
        avgSeconds: row.calls === 0 ? 0 : Math.round(row.seconds / row.calls),
      }))
      .sort((a, b) => b.assigned - a.assigned);
  }, [assignments, callLogs]);

  // Việc của tôi: phân đơn gọi điện giao cho tài khoản đang đăng nhập,
  // mới nhất lên trước. Tách thành đang hoạt động (Chờ xử lý/Đang xử lý)
  // và đã xong trong ngày hôm nay theo giờ Việt Nam (Hoàn thành, ngày
  // cập nhật là hôm nay); phân đơn hoàn thành từ hôm trước chỉ còn trong
  // Lịch sử liên hệ.
  const myActiveAssignments = useMemo(
    () =>
      assignments
        .filter(
          (item) =>
            item.kind === "telesale" &&
            item.assignedTo === username &&
            (item.status === "Chờ xử lý" || item.status === "Đang xử lý"),
        )
        .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0)),
    [assignments, username],
  );
  const myDoneTodayAssignments = useMemo(
    () =>
      assignments
        .filter(
          (item) =>
            item.kind === "telesale" &&
            item.assignedTo === username &&
            item.status === "Hoàn thành" &&
            isTodayVn(item.updatedAt),
        )
        .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0)),
    [assignments, username],
  );
  // Mục "Đã xong hôm nay" thu gọn mặc định, bấm để mở ra xem.
  const [doneTodayOpen, setDoneTodayOpen] = useState(false);

  // Đổi trạng thái nhận cuộc gọi trên server. Chuyển sang 'Sẵn sàng'
  // mà chưa cầm phân đơn nào thì tự lấy cuộc tiếp theo.
  const changeAgentStatus = async (status: CskhAgentStatusValue) => {
    setAgentBusy(true);
    setCallsErrorText("");
    try {
      const response = await fetch("/api/cskh-agent-status", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!response.ok) {
        const data: unknown = await response.json().catch(() => null);
        const message = (data as { message?: unknown } | null)?.message;
        setCallsErrorText(
          typeof message === "string" && message !== ""
            ? message
            : `Không đổi được trạng thái (${response.status}).`,
        );
        return;
      }
      const data = (await response.json()) as CskhAgentStatus;
      setAgentStatus(data.status);
      if (data.status === "Sẵn sàng" && myActiveAssignments.length === 0) {
        await fetchNextCall();
      }
    } catch {
      setCallsErrorText("Không gọi được máy chủ, thử lại sau.");
    } finally {
      setAgentBusy(false);
    }
  };

  // Mở màn khi đã đăng nhập ở 'Sẵn sàng' mà chưa cầm phân đơn nào thì tự
  // lấy cuộc tiếp theo (tương đương bấm nút lấy tay, server tự gán theo
  // đúng luật xếp hạng). Chỉ chạy 1 lần lúc mở màn: đổi trạng thái và ghi
  // kết quả xong đã có đường gọi riêng; lần lấy này trả luôn phân đơn đã
  // tự gán (nếu có), không tạo trùng.
  const autoAssignedOnLoad = useRef(false);
  useEffect(() => {
    if (autoAssignedOnLoad.current) return;
    autoAssignedOnLoad.current = true;
    if (agentStatus === "Sẵn sàng" && myActiveAssignments.length === 0) {
      void fetchNextCall();
    }
  }, [agentStatus, fetchNextCall, myActiveAssignments]);

  // Tra cứu thông tin đầy đủ của đơn theo mã, để hiện trong dòng việc
  // và thẻ cuộc gọi tiếp theo.
  const orderInfoById = useMemo(
    () => new Map(orderInfo.map((info) => [info.id, info])),
    [orderInfo],
  );
  const nextCallInfo =
    nextCall === null || nextCall.order === null
      ? undefined
      : orderInfoById.get(nextCall.order.orderId);

  // Form ghi kết quả theo từng phân đơn: kết quả, thời lượng giây, ghi
  // chú không bắt buộc, kèm điều chỉnh đơn theo kết quả gọi (mặc định
  // không điều chỉnh). Thời lượng để trống hoặc âm thì không cho ghi.
  // Điều chỉnh vừa ghi xong (đọc từ response) hiện ngay ở dòng đã hoàn
  // thành; tải lại trang thì đọc từ nhật ký đã lưu.
  const [callForms, setCallForms] = useState<
    Record<
      string,
      {
        result: CallResult;
        duration: string;
        note: string;
        orderAction: CallOrderAction;
        newAddress: string;
        cancelReason: string;
        newDeadline: string;
      }
    >
  >({});
  const callFormFor = (id: string) =>
    callForms[id] ?? {
      result: "Thành công",
      duration: "",
      note: "",
      orderAction: "none" as CallOrderAction,
      newAddress: "",
      cancelReason: "",
      newDeadline: "",
    };
  const setCallForm = (
    id: string,
    patch: Partial<{
      result: CallResult;
      duration: string;
      note: string;
      orderAction: CallOrderAction;
      newAddress: string;
      cancelReason: string;
      newDeadline: string;
    }>,
  ) => setCallForms((prev) => ({ ...prev, [id]: { ...callFormFor(id), ...patch } }));
  const [loggedAdjustments, setLoggedAdjustments] = useState<
    Record<string, { action: CallOrderAction; detail: string | null }>
  >({});
  // Mã phê duyệt hủy tạo kèm khi ghi hủy (assignmentId -> approvalId):
  // có yêu cầu thì lịch sử hiện "đã gửi yêu cầu chờ duyệt" thay vì "đã
  // hủy đơn". Chỉ sống trong phiên: nhật ký vừa ghi chưa có trong danh
  // sách đã tải nên dòng hoàn thành đọc mã từ đây; tải lại trang thì
  // nhật ký đã lưu mang sẵn cancelApprovalId nên vẫn hiện đúng.
  const [loggedCancelRequests, setLoggedCancelRequests] = useState<
    Record<string, string>
  >({});

  // 3 tab cấp trang: Yêu cầu hỗ trợ, Cuộc gọi, Lịch sử liên hệ. Mặc định
  // là Yêu cầu hỗ trợ (mục đầu tiên như hiện tại); CSKH thuần mở màn
  // vào thẳng Cuộc gọi (tab Công việc). Một tab hiện tại một thời điểm,
  // bấm tab thì hiện nội dung thay vì kéo xuống.
  type PageTab = "tickets" | "calls" | "history";
  const PAGE_TABS: { key: PageTab; label: string }[] = [
    { key: "tickets", label: "Yêu cầu hỗ trợ" },
    { key: "calls", label: "Cuộc gọi" },
    { key: "history", label: "Lịch sử liên hệ" },
  ];
  const [pageTab, setPageTab] = useState<PageTab>(isCskhOnly ? "calls" : "tickets");

  // 4 tab của mục Cuộc gọi, theo 4 chế độ xem của màn Telesale cũ:
  // Tất cả cuộc gọi (hợp nhất), Phân chia đơn, Công việc, Nhân viên.
  // Tab mặc định là Tất cả cuộc gọi; tab Công việc chỉ hiện với vai CSKH.
  // CSKH thuần mở màn vào thẳng tab Công việc.
  type CallTab = "overview" | "assign" | "work" | "staff";
  const CALL_TABS: { key: CallTab; label: string }[] = [
    { key: "overview", label: "Tất cả cuộc gọi" },
    { key: "assign", label: "Phân chia đơn" },
    { key: "work", label: "Công việc" },
    { key: "staff", label: "Nhân viên" },
  ];
  const [callTab, setCallTab] = useState<CallTab>(isCskhOnly ? "work" : "overview");

  // Bảng đơn ưu tiên ở tab Phân chia đơn: giữ nguyên cột và bộ lọc của
  // màn Telesale cũ (tìm kiếm, sắp xếp ETA, 7 dòng 1 trang).
  const [callSearch, setCallSearch] = useState("");
  const [callSortByEta, setCallSortByEta] = useState(false);
  const [callPage, setCallPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);

  // Lịch sử liên hệ tăng theo từng cuộc gọi nên phân trang 6 dòng/trang,
  // dùng chung PAGE_SIZE của màn.
  const historyTotalPages = Math.max(1, Math.ceil(historyRows.length / PAGE_SIZE));
  const historySafePage = Math.min(historyPage, historyTotalPages);
  const historyPaged = historyRows.slice((historySafePage - 1) * PAGE_SIZE, historySafePage * PAGE_SIZE);
  const historyRange =
    historyRows.length === 0
      ? { start: 0, end: 0, total: 0 }
      : {
          start: (historySafePage - 1) * PAGE_SIZE + 1,
          end: Math.min(historySafePage * PAGE_SIZE, historyRows.length),
          total: historyRows.length,
        };

  const filteredPriority = useMemo(() => {
    const query = callSearch.trim().toLowerCase();
    let result = priorityRows;
    if (query) {
      result = priorityRows.filter(
        (row) =>
          row.id.toLowerCase().includes(query) ||
          row.customer.toLowerCase().includes(query) ||
          row.phone.includes(query),
      );
    }
    if (callSortByEta) {
      // Quá hạn (etaMinutes -1) lên trước, không có mốc xuống cuối.
      const key = (row: PriorityRow) =>
        row.etaMinutes === null ? Number.MAX_SAFE_INTEGER : row.etaMinutes;
      result = [...result].sort((a, b) => key(a) - key(b));
    }
    return result;
  }, [priorityRows, callSearch, callSortByEta]);

  const callTotalPages = Math.max(1, Math.ceil(filteredPriority.length / CALL_PAGE_SIZE));
  const callPageRows = filteredPriority.slice(
    (callPage - 1) * CALL_PAGE_SIZE,
    callPage * CALL_PAGE_SIZE,
  );

  const priorityOverviewColumns: TableColumn<PriorityRow>[] = [
    { key: "id", header: "Mã đơn", render: (row) => <span className="font-medium text-gray-900">{row.id}</span>, cellClassName: "w-[109px]" },
    { key: "channel", header: "Kênh", render: (row) => row.channel, cellClassName: "w-[89px]" },
    { key: "customer", header: "Khách hàng", render: (row) => row.customer, cellClassName: "w-[149px]" },
    { key: "phone", header: "SĐT", render: (row) => row.phone, cellClassName: "w-[129px]" },
    { key: "deadline", header: "Mốc giao hẹn", render: (row) => row.deadline, cellClassName: "w-[119px]" },
    { key: "product", header: "Sản phẩm", render: (row) => row.product, cellClassName: "w-[187px]" },
    {
      key: "eta",
      header: "Hạn giao",
      render: (row) => (
        <span className={row.eta === "Quá hạn" || isUrgentEta(row.eta) ? "font-medium text-red-700 tabular-nums" : "tabular-nums"}>
          {row.eta}
        </span>
      ),
      cellClassName: "w-[92px]",
    },
    { key: "suggestion", header: "Gợi ý", render: (row) => row.suggestion, cellClassName: "w-[129px]" },
    { key: "reason", header: "Lý do", render: (row) => row.reason, cellClassName: "w-[179px]" },
  ];
  // Control chia đơn gọi điện cho 1 đơn: chọn nhân viên CSKH rồi bấm Chia
  // đơn (chỉ Điều phối viên; API kiểm tra lại). Đã có phân đơn telesale
  // đang hoạt động thì hiện tên người nhận, không chia trùng. Dùng chung
  // cho bảng đơn ưu tiên và mục Chờ chia (đơn lỗi tách đã chuyển sang
  // hàng chờ CSKH).
  const assignControlFor = (orderId: string) => {
    const active = activeAssignmentByOrder.get(orderId);
    if (active) {
      return <span className="text-xs text-gray-500">Đã chia cho {active.assignedTo}</span>;
    }
    const selected = assignTo[orderId] ?? DEFAULT_ASSIGNEE;
    return (
      <span className="flex items-center gap-2">
        <select
          value={selected}
          onChange={(e) => setAssignTo((prev) => ({ ...prev, [orderId]: e.target.value }))}
          aria-label={`Chọn nhân viên cho đơn ${orderId}`}
          className="h-9 rounded-md border border-gray-300 px-2 text-sm text-gray-700"
        >
          {DEMO_CSKH_ACCOUNTS.map((account) => (
            <option key={account} value={account}>{account}</option>
          ))}
        </select>
        <button
          type="button"
          disabled={busyCall !== null}
          onClick={() =>
            postCall(
              "/api/assignments",
              { orderId, kind: "telesale", assignedTo: selected },
              `assign-${orderId}`,
            )
          }
          className="flex h-9 shrink-0 items-center justify-center rounded-md bg-primary px-3 text-sm font-medium text-white disabled:opacity-50"
        >
          {busyCall === `assign-${orderId}` ? "Đang chia..." : "Chia đơn"}
        </button>
      </span>
    );
  };

  // Đơn lỗi tách đã chuyển sang hàng chờ CSKH mà chưa có phân đơn telesale
  // đang hoạt động: Điều phối viên chia tay ở mục Chờ chia. Đơn đã có
  // phân đơn đang hoạt động thì rời khỏi mục này (đi vào danh sách việc
  // của nhân viên CSKH đó).
  const waitingRouted = useMemo(
    () =>
      routedOrders.filter((order) => !activeAssignmentByOrder.has(order.id)),
    [routedOrders, activeAssignmentByOrder],
  );
  const waitingColumns: TableColumn<RoutedOrder>[] = [
    {
      key: "id",
      header: "Mã đơn",
      render: (row) => (
        <span className="font-medium text-gray-900">{row.id}</span>
      ),
      cellClassName: "w-[109px]",
    },
    {
      key: "customer",
      header: "Khách hàng",
      render: (row) => row.customer,
      cellClassName: "w-[149px]",
    },
    {
      key: "phone",
      header: "SĐT",
      render: (row) => row.phone ?? "-",
      cellClassName: "w-[129px]",
    },
    {
      key: "reason",
      header: "Lý do",
      render: (row) => row.reason ?? "-",
      cellClassName: "w-[219px]",
    },
    {
      key: "routedAt",
      header: "Đã chuyển lúc",
      render: (row) => {
        const date = new Date(row.routedToCskhAt);
        if (Number.isNaN(date.getTime())) {
          return "-";
        }
        return new Intl.DateTimeFormat("vi-VN", {
          timeZone: "Asia/Ho_Chi_Minh",
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }).format(date);
      },
      cellClassName: "w-[149px]",
    },
  ];
  if (isDispatcher) {
    waitingColumns.push({
      key: "assign-action",
      header: "Chia đơn",
      render: (row) => assignControlFor(row.id),
      cellClassName: "w-[260px]",
    });
  }

  // Bảng đơn ưu tiên ở tab Phân chia đơn: thêm cột Phân đơn và (chỉ điều
  // phối viên) cột Chia đơn; các cột khác giữ nguyên như tab Tổng quan.
  const priorityAssignColumns: TableColumn<PriorityRow>[] = [
    ...priorityOverviewColumns,
    {
      key: "assign",
      header: "Phân đơn",
      render: (row) => {
        const item = latestAssignmentByOrder.get(row.id);
        const label = assignmentLabel(row);
        return (
          <span className="flex flex-col gap-1">
            <span
              className={`inline-flex h-[22px] w-fit items-center rounded-full px-[10px] text-xs font-medium ${ASSIGN_STATUS_PILL[label] ?? "bg-gray-100 text-gray-700"}`}
            >
              {label}
            </span>
            {item && <span className="text-xs text-gray-500">{item.assignedTo}</span>}
          </span>
        );
      },
      cellClassName: "w-[149px]",
    },
  ];
  if (isDispatcher) {
    priorityAssignColumns.push({
      key: "assign-action",
      header: "Chia đơn",
      render: (row) => assignControlFor(row.id),
      cellClassName: "w-[260px]",
    });
  }

  // Danh sách hợp nhất "Tất cả cuộc gọi" (tab Tổng quan cũ): gộp 3
  // nguồn thành 1 danh sách để tra cứu, không thêm nút chia đơn.
  // Chờ gọi: đơn ưu tiên chưa có phân đơn đang hoạt động ("Chưa gọi")
  // + đơn đã chuyển vào hàng chờ mà chưa có phân đơn đang hoạt động
  // ("Chờ chia"). Đơn vừa ưu tiên vừa chờ chia chỉ hiện 1 dòng ở phần
  // chờ gọi, trạng thái "Chờ chia", lý do chuyển vào thắng, giữ lý do
  // ưu tiên + gợi ý nếu có. Đã xử lý: mỗi cuộc gọi đã ghi là 1 dòng.
  // Đơn đã có dòng đã xử lý thì không hiện dòng chờ gọi nữa (Đã xử lý
  // thắng, để không trùng 2 dòng cho cùng 1 mã đơn). Thứ tự: dòng chờ
  // gọi theo hạn giao tăng dần (quá hạn trước), dòng lịch sử theo thời
  // gian mới nhất trước.
  const allCallsRows: AllCallsRow[] = useMemo(() => {
    const waitingById = new Map<string, AllCallsRow>();
    for (const row of priorityRows) {
      if (activeAssignmentByOrder.has(row.id)) continue;
      waitingById.set(row.id, {
        key: `wait-${row.id}`,
        orderId: row.id,
        customer: row.customer,
        phone: row.phone,
        channel: row.channel,
        product: row.product,
        deadline: row.deadline,
        eta: row.eta,
        etaMinutes: row.etaMinutes,
        reason: row.reason,
        suggestion: row.suggestion,
        status: "Chưa gọi",
        calledAt: "-",
        caller: "-",
        result: "-",
      });
    }
    for (const row of waitingRouted) {
      const routedReason = row.reason ?? "Lỗi phân tách";
      const existing = waitingById.get(row.id);
      if (existing !== undefined) {
        existing.status = "Chờ chia";
        existing.reason =
          existing.reason === "-"
            ? routedReason
            : `${routedReason} · ${existing.reason}`;
        continue;
      }
      const info = orderInfoById.get(row.id);
      waitingById.set(row.id, {
        key: `wait-${row.id}`,
        orderId: row.id,
        customer: row.customer,
        phone: row.phone ?? "-",
        channel: info?.channel ?? "-",
        product: info?.product ?? "-",
        deadline: info?.deadline ?? "-",
        eta: info?.eta ?? "-",
        etaMinutes: info?.etaMinutes ?? null,
        reason: routedReason,
        suggestion: info?.suggestion ?? "-",
        status: "Chờ chia",
        calledAt: "-",
        caller: "-",
        result: "-",
      });
    }
    const waiting = Array.from(waitingById.values()).sort((a, b) => {
      if (a.etaMinutes === null && b.etaMinutes === null) return 0;
      if (a.etaMinutes === null) return 1;
      if (b.etaMinutes === null) return -1;
      return a.etaMinutes - b.etaMinutes;
    });
    const done: AllCallsRow[] = historyRows.map((row, index) => {
      const info = orderInfoById.get(row.orderId);
      return {
        key: `done-${row.orderId}-${index}`,
        orderId: row.orderId,
        customer: row.customer,
        phone: row.phone,
        channel: row.channel,
        product: info?.product ?? "-",
        deadline: info?.deadline ?? "-",
        eta: info?.eta ?? "-",
        etaMinutes: null,
        reason: info?.reason ?? "-",
        suggestion: info?.suggestion ?? "-",
        status: "Đã xử lý",
        calledAt: row.time,
        caller: row.caller,
        result: row.result,
      };
    });
    // Đã xử lý thắng: dòng chờ gọi mà mã đơn đã có trong tập đã xử lý
    // thì bỏ, để cùng 1 mã đơn không hiện 2 dòng.
    const doneOrderIds = new Set(done.map((row) => row.orderId));
    return [
      ...waiting.filter((row) => !doneOrderIds.has(row.orderId)),
      ...done,
    ];
  }, [priorityRows, waitingRouted, historyRows, activeAssignmentByOrder, orderInfoById]);

  // Lọc danh sách hợp nhất: chip theo trạng thái + ô tìm kiếm theo mã
  // đơn, khách hàng, SĐT (tái dùng kiểu lọc của bảng ưu tiên).
  const [allCallsStatus, setAllCallsStatus] = useState<"all" | AllCallsStatus>("all");
  const [allCallsSearch, setAllCallsSearch] = useState("");
  const [allCallsPage, setAllCallsPage] = useState(1);

  const allCallsCounts = useMemo(
    () => ({
      all: allCallsRows.length,
      "Chưa gọi": allCallsRows.filter((row) => row.status === "Chưa gọi").length,
      "Chờ chia": allCallsRows.filter((row) => row.status === "Chờ chia").length,
      "Đã xử lý": allCallsRows.filter((row) => row.status === "Đã xử lý").length,
    }),
    [allCallsRows],
  );

  const filteredAllCalls = useMemo(() => {
    const query = allCallsSearch.trim().toLowerCase();
    return allCallsRows.filter((row) => {
      if (allCallsStatus !== "all" && row.status !== allCallsStatus) return false;
      if (
        query &&
        ![row.orderId, row.customer, row.phone].some((value) =>
          value.toLowerCase().includes(query),
        )
      ) {
        return false;
      }
      return true;
    });
  }, [allCallsRows, allCallsStatus, allCallsSearch]);

  const allCallsTotalPages = Math.max(1, Math.ceil(filteredAllCalls.length / CALL_PAGE_SIZE));
  const allCallsSafePage = Math.min(allCallsPage, allCallsTotalPages);
  const allCallsPaged = filteredAllCalls.slice(
    (allCallsSafePage - 1) * CALL_PAGE_SIZE,
    allCallsSafePage * CALL_PAGE_SIZE,
  );
  const allCallsRange =
    filteredAllCalls.length === 0
      ? { start: 0, end: 0, total: 0 }
      : {
          start: (allCallsSafePage - 1) * CALL_PAGE_SIZE + 1,
          end: Math.min(allCallsSafePage * CALL_PAGE_SIZE, filteredAllCalls.length),
          total: filteredAllCalls.length,
        };

  // Thống kê cuộc gọi theo ngày và theo nhân viên, tính sẵn ở server
  // từ nhật ký cuộc gọi thật: mặc định là hôm nay theo ngày hiện tại
  // của hệ thống, đổi ô ngày thì tải lại từ /api/call-stats?date=...
  const [callStats, setCallStats] = useState<ApiCallStats | null>(initialCallStats);
  const [statsDate, setStatsDate] = useState(initialCallStats?.date ?? "");
  const [statsBusy, setStatsBusy] = useState(false);
  const [statsErrorText, setStatsErrorText] = useState("");
  const fetchCallStats = async (date: string) => {
    setStatsBusy(true);
    setStatsErrorText("");
    try {
      const response = await fetch(
        date === "" ? "/api/call-stats" : `/api/call-stats?date=${encodeURIComponent(date)}`,
      );
      if (!response.ok) {
        const data: unknown = await response.json().catch(() => null);
        const message = (data as { message?: unknown } | null)?.message;
        setStatsErrorText(
          typeof message === "string" && message !== ""
            ? message
            : `Không tải được thống kê cuộc gọi (${response.status}).`,
        );
        return;
      }
      const data = (await response.json()) as ApiCallStats;
      setCallStats(data);
      setStatsDate(data.date);
    } catch {
      setStatsErrorText("Không gọi được máy chủ, thử lại sau.");
    } finally {
      setStatsBusy(false);
    }
  };

  // Ngày YYYY-MM-DD thành DD/MM/YYYY để hiện tiêu đề, sai thì giữ nguyên.
  const formatStatsDate = (date: string): string => {
    const parts = date.split("-");
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : date;
  };

  const statsAgentColumns: TableColumn<CallStatsAgentRow>[] = [
    { key: "caller", header: "Nhân viên", render: (row) => <span className="font-medium text-gray-900">{row.caller}</span>, cellClassName: "w-[180px]" },
    { key: "total", header: "Tổng cuộc gọi", render: (row) => row.total, cellClassName: "w-[120px]" },
    { key: "success", header: "Thành công", render: (row) => row.success, cellClassName: "w-[110px]" },
    { key: "failed", header: "Thất bại", render: (row) => row.failed, cellClassName: "w-[110px]" },
    { key: "noAnswer", header: "Không nghe máy", render: (row) => row.noAnswer, cellClassName: "w-[130px]" },
    { key: "callback", header: "Hẹn gọi lại", render: (row) => row.callback, cellClassName: "w-[120px]" },
    { key: "avgDurationSeconds", header: "Thời lượng TB (giây)", render: (row) => row.avgDurationSeconds, cellClassName: "w-[150px]" },
  ];

  const allCallsColumns: TableColumn<AllCallsRow>[] = [
    { key: "orderId", header: "Mã đơn", render: (row) => <span className="font-medium text-gray-900">{row.orderId}</span>, cellClassName: "w-[109px]" },
    { key: "customer", header: "Khách hàng", render: (row) => row.customer, cellClassName: "w-[149px]" },
    { key: "phone", header: "SĐT", render: (row) => row.phone, cellClassName: "w-[129px]" },
    { key: "channel", header: "Kênh", render: (row) => row.channel, cellClassName: "w-[89px]" },
    { key: "product", header: "Sản phẩm", render: (row) => row.product, cellClassName: "w-[187px]" },
    { key: "deadline", header: "Mốc giao hẹn", render: (row) => row.deadline, cellClassName: "w-[119px]" },
    {
      key: "eta",
      header: "Hạn giao",
      render: (row) => (
        <span className={row.eta === "Quá hạn" || isUrgentEta(row.eta) ? "font-medium text-red-700 tabular-nums" : "tabular-nums"}>
          {row.eta}
        </span>
      ),
      cellClassName: "w-[92px]",
    },
    { key: "reason", header: "Lý do", render: (row) => row.reason, cellClassName: "w-[179px]" },
    { key: "suggestion", header: "Gợi ý", render: (row) => row.suggestion, cellClassName: "w-[129px]" },
    {
      key: "status",
      header: "Trạng thái",
      render: (row) => (
        <span className={`inline-flex h-[22px] items-center rounded-full px-[10px] text-xs font-medium ${ALL_CALLS_STATUS_PILL[row.status]}`}>
          {row.status}
        </span>
      ),
      cellClassName: "w-[110px]",
    },
    { key: "calledAt", header: "Thời gian gọi", render: (row) => row.calledAt, cellClassName: "w-[130px]" },
    { key: "caller", header: "Người gọi", render: (row) => row.caller, cellClassName: "w-[150px]" },
    { key: "result", header: "Kết quả", render: (row) => row.result, cellClassName: "w-[120px]" },
  ];

  // Đổi trạng thái ticket: chỉ đi xuôi 1 bước, gọi API rồi tải lại dữ
  // liệu server. Ẩn/hiện nút chỉ là tiện ích giao diện; API kiểm tra
  // lại vai trò và trạng thái ở mỗi thao tác.
  const changeTicketStatus = async (row: TicketRow) => {
    const next = nextTicketStatus(row.status);
    if (!next) return;
    setBusyTicket(`status-${row.id}`);
    setTicketErrorText("");
    try {
      const response = await fetch(`/api/tickets/${encodeURIComponent(row.id)}/status`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (!response.ok) {
        const data: unknown = await response.json().catch(() => null);
        const message = (data as { message?: unknown } | null)?.message;
        setTicketErrorText(
          typeof message === "string" && message !== ""
            ? message
            : `Đổi trạng thái lỗi (${response.status}).`,
        );
        return;
      }
      router.refresh();
    } catch {
      setTicketErrorText("Không gọi được máy chủ, thử lại sau.");
    } finally {
      setBusyTicket(null);
    }
  };

  // Bảng ticket thêm cột Thao tác khi vai được ghi: nút chuyển sang trạng
  // thái kế tiếp, chỉ hiện khi ticket luồng cũ chưa đóng. Ticket ở hàng
  // chờ duyệt thì hiện nhãn chờ, quyết định ở màn Hàng chờ duyệt ticket;
  // vai không được ghi thì bảng giữ nguyên 9 cột đóng băng.
  const ticketTableColumns: TableColumn<TicketRow>[] = canWriteTicket
    ? [
        ...ticketColumns,
        {
          key: "action",
          header: "Thao tác",
          render: (row) => {
            const next = nextTicketStatus(row.status);
            if (!next) {
              const label =
                row.status === "Đã đóng"
                  ? "Đã đóng"
                  : row.status === "Từ chối"
                    ? "Đã từ chối"
                    : row.status === "Đã duyệt"
                      ? "Đã duyệt - chờ áp"
                      : "Chờ duyệt";
              return <span className="text-xs text-gray-400">{label}</span>;
            }
            const busy = busyTicket === `status-${row.id}`;
            return (
              <button
                type="button"
                disabled={busyTicket !== null}
                onClick={() => changeTicketStatus(row)}
                className="flex h-8 items-center justify-center whitespace-normal rounded-md border border-gray-300 px-2 text-xs font-medium text-gray-700 disabled:opacity-50"
              >
                {busy ? "Đang chuyển..." : `Chuyển sang ${next}`}
              </button>
            );
          },
          cellClassName: "w-[160px]",
        },
      ]
    : ticketColumns;

  // Khối bảng đơn ưu tiên (tìm kiếm, sắp xếp ETA, phân trang 7 dòng),
  // dùng cho tab Phân chia đơn.
  const priorityTable = (columns: TableColumn<PriorityRow>[]) => (
    <div>
      <p className="mb-2 text-sm font-semibold text-gray-900">
        ĐƠN NÊN ƯU TIÊN GỌI ({filteredPriority.length})
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="text"
          value={callSearch}
          onChange={(e) => {
            setCallSearch(e.target.value);
            setCallPage(1);
          }}
          placeholder="Tìm mã đơn, SĐT, khách hàng..."
          aria-label="Tìm đơn ưu tiên"
          className="h-10 w-[340px] max-w-full rounded-md border border-gray-300 px-3 text-sm text-gray-900 placeholder:text-gray-500"
        />
        <button
          type="button"
          onClick={() => {
            setCallSortByEta((current) => !current);
            setCallPage(1);
          }}
          className={`flex h-9 items-center justify-center rounded-md border px-3 text-sm font-medium ${
            callSortByEta
              ? "border-primary bg-primary text-white"
              : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          Sắp xếp theo hạn giao
        </button>
        <button
          type="button"
          onClick={() => {
            setCallSearch("");
            setCallSortByEta(false);
            setCallPage(1);
          }}
          className="flex h-9 items-center justify-center rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Xóa bộ lọc
        </button>
      </div>
      <div className="mt-3 overflow-x-auto">
        <Table
          columns={columns}
          rows={callPageRows}
          rowKey={(row) => row.id}
          emptyText="Không có đơn nào cần ưu tiên gọi"
          bare
        />
      </div>
      <Pagination
        page={callPage}
        totalPages={callTotalPages}
        onPageChange={setCallPage}
        range={{
          start: filteredPriority.length === 0 ? 0 : (callPage - 1) * CALL_PAGE_SIZE + 1,
          end: Math.min(callPage * CALL_PAGE_SIZE, filteredPriority.length),
          total: filteredPriority.length,
        }}
      />
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <h1 className="flex-1 text-xl font-bold text-slate-900">Chăm sóc khách hàng</h1>
        {canWriteTicket && !isCskhOnly && (
          <button
            type="button"
            onClick={openForm}
            className="flex h-9 items-center justify-center rounded-md bg-primary px-3 text-sm font-medium text-white"
          >
            Tạo ticket hủy / hoàn
          </button>
        )}
      </div>

      {!isCskhOnly && (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-5">
            <p className="text-sm font-medium text-gray-600">{kpi.label}</p>
            <p className="text-xl font-bold text-slate-900">{kpi.value}</p>
          </div>
        ))}
      </div>
      )}

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Mục chăm sóc khách hàng">
        {PAGE_TABS.filter((item) => !isCskhOnly || item.key !== "tickets").map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={pageTab === item.key}
            onClick={() => setPageTab(item.key)}
            className={`flex h-9 items-center justify-center rounded-md px-3 text-sm ${
              pageTab === item.key
                ? "bg-primary font-bold text-white"
                : "border border-gray-100 bg-white font-medium text-gray-700 hover:bg-gray-50"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {pageTab === "tickets" && (ticketsError !== null ? (
        <div className="rounded-lg border border-gray-200 bg-white p-4">
          <p className="text-sm font-semibold text-gray-900">Yêu cầu hỗ trợ</p>
          <p className="mt-2 text-sm text-gray-700">
            {ticketsError === "unauthorized" ? (
              <>
                Phiên đăng nhập đã hết hạn.{" "}
                <Link href="/api/auth/login" className="font-medium text-red-700 underline">
                  Đăng nhập lại
                </Link>{" "}
                để xem yêu cầu hỗ trợ từ API.
              </>
            ) : (
              "Không tải được yêu cầu hỗ trợ. Tải lại trang để thử lại."
            )}
          </p>
        </div>
      ) : (
        <>
      <div className="rounded-lg border border-gray-200 bg-white">
        <div className="flex items-center gap-3 px-4 py-3">
          <p className="flex-1 text-sm">
            <span className="font-bold text-red-800">CẢNH BÁO: {bannerCounts.late} đơn trễ hạn - {bannerCounts.toCall} đơn chưa gọi lại.</span>
          </p>
          <button
            type="button"
            onClick={showCallList}
            className="flex h-9 items-center justify-center rounded-md bg-primary px-3 text-sm font-medium text-white"
          >
            Xem danh sách cần gọi
          </button>
        </div>
        <div className="h-[3px] w-full bg-red-600" />
      </div>

      <div className="rounded-lg border border-gray-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Tìm mã đơn, khách hàng, nội dung..."
            aria-label="Tìm mã đơn, khách hàng, nội dung"
            className="h-10 w-[340px] rounded-md border border-gray-300 px-3 text-sm text-gray-900 placeholder:text-gray-500"
          />
          <select
            value={typeFilter}
            onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }}
            aria-label="Loại yêu cầu"
            className="h-10 w-[200px] rounded-md border border-gray-300 px-3 text-sm text-gray-700"
          >
            <option value="">Tất cả loại yêu cầu</option>
            {TICKET_TYPES.map((type) => (
              <option key={type} value={type}>{type}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            aria-label="Trạng thái"
            className="h-10 w-[180px] rounded-md border border-gray-300 px-3 text-sm text-gray-700"
          >
            <option value="">Tất cả trạng thái</option>
            {TICKET_STATUSES.map((status) => (
              <option key={status} value={status}>{status}</option>
            ))}
          </select>
          <select
            value={channelFilter}
            onChange={(e) => { setChannelFilter(e.target.value); setPage(1); }}
            aria-label="Kênh"
            className="h-10 w-[160px] rounded-md border border-gray-300 px-3 text-sm text-gray-700"
          >
            <option value="">Tất cả kênh</option>
            {TICKET_CHANNELS.map((channel) => (
              <option key={channel} value={channel}>{channel}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={resetFilters}
            className="flex h-9 items-center justify-center rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Xóa bộ lọc
          </button>
        </div>
        {callOnly && (
          <div className="mt-3 flex items-center gap-2">
            <p className="text-sm text-gray-700">Đang lọc: {bannerCounts.toCall} yêu cầu cần gọi lại.</p>
            <button
              type="button"
              onClick={() => { setCallOnly(false); setPage(1); }}
              className="rounded-md px-2 py-1 text-xs font-medium text-primary hover:bg-slate-100"
            >
              Bỏ lọc này
            </button>
          </div>
        )}
      </div>

      <div ref={tableRef} className="overflow-hidden rounded-lg border border-gray-200 bg-white">
        <div className="flex h-11 items-center px-4">
          <p className="text-sm font-semibold text-gray-900">Yêu cầu hỗ trợ</p>
        </div>
        {ticketErrorText !== "" && (
          <p className="px-4 pb-2 text-sm text-red-700">{ticketErrorText}</p>
        )}
        <Table
          columns={ticketTableColumns}
          rows={pageRows}
          rowKey={(row) => row.id}
          emptyText="Không có yêu cầu nào khớp bộ lọc"
          bare
        />
        <Pagination
          page={page}
          totalPages={totalPages}
          onPageChange={setPage}
          range={{ start: filtered.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1, end: Math.min(page * PAGE_SIZE, filtered.length), total: filtered.length }}
        />
      </div>
        </>
      ))}

      {pageTab === "tickets" && (
      <div className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-4">
        <p className="text-sm font-semibold text-gray-900">
          {returnsError === null
            ? `Hoàn hàng theo kênh (${totalReturns}/${totalOrders} đơn = ${totalPercent}%)`
            : "Hoàn hàng theo kênh"}
        </p>
        {returnsError !== null ? (
          <p className="text-sm text-gray-700">
            {returnsError === "unauthorized" ? (
              <>
                Phiên đăng nhập đã hết hạn.{" "}
                <Link href="/api/auth/login" className="font-medium text-red-700 underline">
                  Đăng nhập lại
                </Link>{" "}
                để xem hoàn hàng theo kênh từ API.
              </>
            ) : (
              "Không tải được hoàn hàng theo kênh. Tải lại trang để thử lại."
            )}
          </p>
        ) : (
          <>
            {returnChannels.map((row) => (
              <div key={row.channel} className="flex items-center gap-3">
                <p className="w-[110px] text-[13px] font-medium text-gray-800">{row.channel}</p>
                <div className="h-[10px] w-[520px] max-w-full rounded-full bg-gray-200">
                  <div
                    className="h-[10px] rounded-full bg-red-700"
                    style={{ width: `${row.percent}%` }}
                  />
                </div>
                <p className={`text-[13px] font-semibold ${row.percent >= 18 ? "text-red-700" : "text-gray-800"}`}>
                  {row.returns}/{row.orders} đơn ({row.percent}%)
                </p>
              </div>
            ))}
            <p className="text-xs text-gray-500">{warningNote}</p>
          </>
        )}
      </div>
      )}

      {pageTab === "calls" && (
      <div className="flex flex-col gap-4 rounded-lg border border-gray-200 bg-white p-4">
        <p className="text-sm font-semibold text-gray-900">Cuộc gọi</p>
        {callsError !== null ? (
          <p className="text-sm text-gray-700">
            {callsError === "unauthorized" ? (
              <>
                Phiên đăng nhập đã hết hạn.{" "}
                <Link href="/api/auth/login" className="font-medium text-red-700 underline">
                  Đăng nhập lại
                </Link>{" "}
                để xem cuộc gọi từ API.
              </>
            ) : (
              "Không tải được cuộc gọi. Tải lại trang để thử lại."
            )}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Chế độ xem cuộc gọi">
              {CALL_TABS.filter((item) =>
                isCskhOnly ? item.key === "work" : item.key !== "work" || isCskh,
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={callTab === item.key}
                  onClick={() => setCallTab(item.key)}
                  className={`flex h-9 items-center justify-center rounded-md px-3 text-sm ${
                    callTab === item.key
                      ? "bg-primary font-bold text-white"
                      : "border border-gray-100 bg-white font-medium text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {callsErrorText !== "" && (
              <p className="text-sm text-red-700">{callsErrorText}</p>
            )}

            {callTab === "overview" && (
              <div>
                <div className="mb-4">
                  <p className="mb-2 text-sm font-semibold text-gray-900">
                    THỐNG KÊ CUỘC GỌI
                    {callStats !== null ? ` (${formatStatsDate(callStats.date)})` : ""}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor="call-stats-date" className="text-sm text-gray-700">
                      Ngày
                    </label>
                    <input
                      id="call-stats-date"
                      type="date"
                      value={statsDate}
                      disabled={statsBusy}
                      onChange={(e) => {
                        const date = e.target.value;
                        setStatsDate(date);
                        if (date !== "") void fetchCallStats(date);
                      }}
                      aria-label="Ngày thống kê cuộc gọi"
                      className="h-9 rounded-md border border-gray-300 px-2 text-sm text-gray-900"
                    />
                    <button
                      type="button"
                      disabled={statsBusy}
                      onClick={() => void fetchCallStats("")}
                      className="flex h-9 items-center justify-center rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      {statsBusy ? "Đang tải..." : "Hôm nay"}
                    </button>
                  </div>
                  {callStatsError !== null ? (
                    <p className="mt-2 text-sm text-gray-700">
                      {callStatsError === "unauthorized" ? (
                        <>
                          Phiên đăng nhập đã hết hạn.{" "}
                          <Link href="/api/auth/login" className="font-medium text-red-700 underline">
                            Đăng nhập lại
                          </Link>{" "}
                          để xem thống kê cuộc gọi từ API.
                        </>
                      ) : (
                        "Không tải được thống kê cuộc gọi. Tải lại trang để thử lại."
                      )}
                    </p>
                  ) : statsErrorText !== "" ? (
                    <p className="mt-2 text-sm text-red-700">{statsErrorText}</p>
                  ) : callStats === null ? (
                    <p className="mt-2 text-sm text-gray-500">Chưa có thống kê cuộc gọi.</p>
                  ) : (
                    <>
                      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <div className="flex flex-col gap-1 rounded-lg border border-gray-200 bg-white p-4">
                          <p className="text-sm font-medium text-gray-600">Tổng cuộc gọi</p>
                          <p className="text-xl font-bold text-slate-900">{callStats.day.total} cuộc</p>
                        </div>
                        <div className="flex flex-col gap-1 rounded-lg border border-gray-200 bg-white p-4">
                          <p className="text-sm font-medium text-gray-600">Thành công</p>
                          <p className="text-xl font-bold text-slate-900">{callStats.day.success}</p>
                        </div>
                        <div className="flex flex-col gap-1 rounded-lg border border-gray-200 bg-white p-4">
                          <p className="text-sm font-medium text-gray-600">Thất bại</p>
                          <p className="text-xl font-bold text-slate-900">{callStats.day.failed}</p>
                        </div>
                        <div className="flex flex-col gap-1 rounded-lg border border-gray-200 bg-white p-4">
                          <p className="text-sm font-medium text-gray-600">Không nghe máy</p>
                          <p className="text-xl font-bold text-slate-900">{callStats.day.noAnswer}</p>
                        </div>
                        <div className="flex flex-col gap-1 rounded-lg border border-gray-200 bg-white p-4">
                          <p className="text-sm font-medium text-gray-600">Hẹn gọi lại</p>
                          <p className="text-xl font-bold text-slate-900">{callStats.day.callback}</p>
                        </div>
                        <div className="flex flex-col gap-1 rounded-lg border border-gray-200 bg-white p-4">
                          <p className="text-sm font-medium text-gray-600">Thời lượng TB</p>
                          <p className="text-xl font-bold text-slate-900">{callStats.day.avgDurationSeconds} giây</p>
                        </div>
                      </div>
                      <div className="mt-3 overflow-x-auto">
                        <Table
                          columns={statsAgentColumns}
                          rows={callStats.byAgent}
                          rowKey={(row) => row.caller}
                          emptyText="Chưa có cuộc gọi nào trong ngày này"
                          bare
                        />
                      </div>
                    </>
                  )}
                </div>
                <p className="mb-2 text-sm font-semibold text-gray-900">
                  TẤT CẢ CUỘC GỌI ({filteredAllCalls.length})
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {(["all", "Chưa gọi", "Chờ chia", "Đã xử lý"] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => {
                        setAllCallsStatus(status);
                        setAllCallsPage(1);
                      }}
                      className={`flex h-9 items-center justify-center rounded-md border px-3 text-sm font-medium ${
                        allCallsStatus === status
                          ? "border-primary bg-primary text-white"
                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {status === "all" ? "Tất cả" : status} (
                      {status === "all" ? allCallsCounts.all : allCallsCounts[status]})
                    </button>
                  ))}
                  <input
                    type="text"
                    value={allCallsSearch}
                    onChange={(e) => {
                      setAllCallsSearch(e.target.value);
                      setAllCallsPage(1);
                    }}
                    placeholder="Tìm mã đơn, SĐT, khách hàng..."
                    aria-label="Tìm cuộc gọi"
                    className="h-10 w-[340px] max-w-full rounded-md border border-gray-300 px-3 text-sm text-gray-900 placeholder:text-gray-500"
                  />
                </div>
                <div className="mt-3 overflow-x-auto">
                  <Table
                    columns={allCallsColumns}
                    rows={allCallsPaged}
                    rowKey={(row) => row.key}
                    emptyText="Không có cuộc gọi nào khớp bộ lọc"
                    bare
                  />
                </div>
                <Pagination
                  page={allCallsSafePage}
                  totalPages={allCallsTotalPages}
                  onPageChange={setAllCallsPage}
                  range={allCallsRange}
                />
              </div>
            )}

            {callTab === "assign" && priorityTable(priorityAssignColumns)}

            {callTab === "assign" && waitingRouted.length > 0 && (
              <div className="mt-6">
                <p className="mb-2 text-sm font-semibold text-gray-900">
                  CHỜ CHIA ({waitingRouted.length})
                </p>
                <div className="overflow-x-auto">
                  <Table
                    columns={waitingColumns}
                    rows={waitingRouted}
                    rowKey={(row) => row.id}
                    emptyText="Không có đơn nào đang chờ chia."
                    bare
                  />
                </div>
              </div>
            )}

            {callTab === "work" && isCskh && (
              <div>
                <p className="mb-2 text-sm font-semibold text-gray-900">VIỆC CỦA TÔI</p>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={agentStatus === "Tạm dừng" || nextCallBusy || busyCall !== null}
                    onClick={() => fetchNextCall()}
                    className="flex h-9 items-center justify-center rounded-md bg-primary px-3 text-sm font-medium text-white disabled:opacity-50"
                  >
                    {nextCallBusy ? "Đang lấy..." : "Lấy cuộc gọi tiếp theo"}
                  </button>
                  <span className="text-sm text-gray-700">Trạng thái:</span>
                  {(["Sẵn sàng", "Đang gọi", "Tạm dừng"] as CskhAgentStatusValue[]).map(
                    (status) => (
                      <button
                        key={status}
                        type="button"
                        disabled={agentBusy || busyCall !== null}
                        onClick={() => changeAgentStatus(status)}
                        className={`flex h-9 items-center justify-center rounded-md border px-3 text-sm font-medium ${
                          agentStatus === status
                            ? "border-primary bg-primary text-white"
                            : "border-gray-300 bg-white text-gray-700 hover:bg-gray-100"
                        }`}
                      >
                        {status}
                      </button>
                    ),
                  )}
                </div>
                {agentStatus !== "Tạm dừng" && nextCall !== null && nextCall.assignment !== null && nextCall.order !== null && (
                  <div className="mb-3 flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 p-3">
                    <p className="text-sm font-semibold text-gray-900">
                      Cuộc gọi tiếp theo (AI gợi ý)
                    </p>
                    <p className="text-sm text-gray-900">
                      Đơn {nextCall.order.orderId} · {nextCall.order.customer}
                      {nextCall.order.phone !== null ? ` · ${nextCall.order.phone}` : ""}
                    </p>
                    <p className="text-sm text-gray-700">
                      {nextCall.order.reason} · Hạn giao {nextCall.order.eta}
                      {nextCall.order.suggestion !== "" ? ` · ${nextCall.order.suggestion}` : ""}
                    </p>
                    {nextCallInfo !== undefined && (
                      <>
                        <p className="text-sm text-gray-700">
                          Địa chỉ: {nextCallInfo.address} · Tin cậy:{" "}
                          {nextCallInfo.addressTrust === null ? (
                            "Chưa tách"
                          ) : (
                            <span className={`font-semibold ${trustTextClass(nextCallInfo.addressTrust)}`}>
                              {nextCallInfo.addressTrust}% ({trustLevel(nextCallInfo.addressTrust)})
                            </span>
                          )}
                        </p>
                        <p className="text-sm text-gray-700">
                          Tổng tiền: {formatMoney(nextCallInfo.total)} · Mốc giao: {nextCallInfo.deadline} · {nextCallInfo.channel}
                          {nextCallInfo.product !== "" ? ` · ${nextCallInfo.product}` : ""}
                        </p>
                        <p className="text-sm text-gray-700">Trạng thái đơn: {nextCallInfo.state}</p>
                      </>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busyCall !== null}
                        onClick={async () => {
                          const ok = await postCall(
                            `/api/assignments/${nextCall.assignment?.id}/start`,
                            {},
                            `start-${nextCall.assignment?.id}`,
                          );
                          if (ok) {
                            setNextCall(null);
                            // Máy đã chuyển trạng thái sang 'Đang gọi'.
                            setAgentStatus("Đang gọi");
                          }
                        }}
                        className="flex h-9 items-center justify-center rounded-md bg-primary px-3 text-sm font-medium text-white disabled:opacity-50"
                      >
                        {busyCall === `start-${nextCall.assignment.id}` ? "Đang bắt đầu..." : "Bắt đầu gọi"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setNextCall(null)}
                        className="flex h-9 items-center justify-center rounded-md border border-gray-300 px-3 text-sm font-medium text-gray-700"
                      >
                        Bỏ qua cuộc này
                      </button>
                    </div>
                  </div>
                )}
                {agentStatus !== "Tạm dừng" && nextCallDone !== "" && (
                  <p className="mb-3 text-sm text-gray-700">{nextCallDone}</p>
                )}
                {myActiveAssignments.length === 0 ? (
                  <p className="text-sm text-gray-500">Chưa có đơn nào được chia cho bạn.</p>
                ) : (
                  <div className="flex flex-col gap-3">
                    {myActiveAssignments.map((item) => {
                      const form = callFormFor(item.id);
                      const durationNumber = Number(form.duration);
                      const durationValid =
                        form.duration.trim() !== "" &&
                        Number.isInteger(durationNumber) &&
                        durationNumber >= 0;
                      // Điều chỉnh đơn cần đủ chi tiết: địa chỉ mới/lý do
                      // hủy không được rỗng, giờ giao mới phải là ngày giờ
                      // hợp lệ trong tương lai.
                      const orderActionValid =
                        form.orderAction === "update-address"
                          ? form.newAddress.trim() !== ""
                          : form.orderAction === "cancel-order"
                            ? form.cancelReason.trim() !== ""
                            : form.orderAction === "reschedule-delivery"
                              ? form.newDeadline !== "" &&
                                !Number.isNaN(Date.parse(form.newDeadline)) &&
                                new Date(form.newDeadline).getTime() >
                                  Date.now()
                              : true;
                      const log = callLogByAssignment.get(item.id);
                      const adjustment =
                        loggedAdjustments[item.id] ??
                        (log !== undefined && log.orderAction !== "none"
                          ? {
                              action: log.orderAction,
                              detail: log.orderActionDetail,
                            }
                          : null);
                      const adjustmentText =
                        adjustment !== null
                          ? callOrderActionText(
                              adjustment.action,
                              adjustment.detail,
                              log?.cancelApprovalId ??
                                loggedCancelRequests[item.id] ??
                                null,
                            )
                          : null;
                      // Thông tin đầy đủ của đơn để xử lý cuộc gọi: lấy
                      // theo mã đơn, thiếu thì chỉ hiện dòng tiêu đề.
                      const info = orderInfoById.get(item.orderId);
                      return (
                        <div
                          key={item.id}
                          className="flex flex-col gap-2 rounded-lg border border-gray-200 p-3"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-medium text-gray-900">Đơn {item.orderId}</p>
                            <span
                              className={`inline-flex h-[22px] items-center rounded-full px-[10px] text-xs font-medium ${MY_STATUS_PILL[item.status]}`}
                            >
                              {item.status}
                            </span>
                            <p className="text-xs text-gray-500">Giao bởi {item.assignedBy}</p>
                          </div>
                          {info !== undefined && (
                            <div className="flex flex-col gap-1 border-t border-gray-100 pt-2 text-sm text-gray-700">
                              <p>
                                <span className="font-medium text-gray-900">{info.customer}</span>
                                {info.phone !== null ? ` · ${info.phone}` : ""} · {info.channel}
                              </p>
                              <p>
                                Địa chỉ: {info.address} · Tin cậy:{" "}
                                {info.addressTrust === null ? (
                                  "Chưa tách"
                                ) : (
                                  <span className={`font-semibold ${trustTextClass(info.addressTrust)}`}>
                                    {info.addressTrust}% ({trustLevel(info.addressTrust)})
                                  </span>
                                )}
                              </p>
                              <p>
                                Tổng tiền: {formatMoney(info.total)} · Mốc giao: {info.deadline} · Hạn giao: {info.eta}
                              </p>
                              <p>
                                Lý do: {info.reason} · Gợi ý: {info.suggestion}
                              </p>
                              <p>
                                Sản phẩm: {info.product === "" ? "-" : info.product} · Trạng thái đơn: {info.state}
                              </p>
                            </div>
                          )}
                          {item.status === "Chờ xử lý" && (
                            <button
                              type="button"
                              disabled={busyCall !== null}
                              onClick={async () => {
                                const ok = await postCall(
                                  `/api/assignments/${item.id}/start`,
                                  {},
                                  `start-${item.id}`,
                                );
                                // Máy đã chuyển trạng thái sang 'Đang gọi'.
                                if (ok) setAgentStatus("Đang gọi");
                              }}
                              className="flex h-9 w-fit items-center justify-center rounded-md bg-primary px-3 text-sm font-medium text-white disabled:opacity-50"
                            >
                              {busyCall === `start-${item.id}` ? "Đang bắt đầu..." : "Bắt đầu gọi"}
                            </button>
                          )}
                          {item.status === "Đang xử lý" && (
                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                value={form.result}
                                onChange={(e) =>
                                  setCallForm(item.id, {
                                    result: e.target.value as CallResult,
                                  })
                                }
                                aria-label="Kết quả cuộc gọi"
                                className="h-9 rounded-md border border-gray-300 px-2 text-sm text-gray-700"
                              >
                                <option value="Thành công">Thành công</option>
                                <option value="Thất bại">Thất bại</option>
                                <option value="Không nghe máy">Không nghe máy</option>
                                <option value="Hẹn gọi lại">Hẹn gọi lại</option>
                              </select>
                              <input
                                type="number"
                                min={0}
                                value={form.duration}
                                onChange={(e) => setCallForm(item.id, { duration: e.target.value })}
                                placeholder="Thời lượng (giây)"
                                aria-label="Thời lượng cuộc gọi (giây)"
                                className="h-9 w-[160px] rounded-md border border-gray-300 px-3 text-sm text-gray-900 placeholder:text-gray-500"
                              />
                              <input
                                type="text"
                                value={form.note}
                                onChange={(e) => setCallForm(item.id, { note: e.target.value })}
                                placeholder="Ghi chú (không bắt buộc)"
                                aria-label="Ghi chú cuộc gọi"
                                className="h-9 w-[220px] rounded-md border border-gray-300 px-3 text-sm text-gray-900 placeholder:text-gray-500"
                              />
                              <select
                                value={form.orderAction}
                                onChange={(e) =>
                                  setCallForm(item.id, {
                                    orderAction: e.target.value as CallOrderAction,
                                  })
                                }
                                aria-label="Điều chỉnh đơn"
                                className="h-9 rounded-md border border-gray-300 px-2 text-sm text-gray-700"
                              >
                                {CALL_ORDER_ACTIONS.map((action) => (
                                  <option key={action.value} value={action.value}>
                                    {action.label}
                                  </option>
                                ))}
                              </select>
                              {form.orderAction === "update-address" && (
                                <input
                                  type="text"
                                  value={form.newAddress}
                                  onChange={(e) => setCallForm(item.id, { newAddress: e.target.value })}
                                  placeholder="Địa chỉ thô mới (bắt buộc)"
                                  aria-label="Địa chỉ thô mới"
                                  className="h-9 w-[260px] rounded-md border border-gray-300 px-3 text-sm text-gray-900 placeholder:text-gray-500"
                                />
                              )}
                              {form.orderAction === "cancel-order" && (
                                <input
                                  type="text"
                                  value={form.cancelReason}
                                  onChange={(e) => setCallForm(item.id, { cancelReason: e.target.value })}
                                  placeholder="Lý do hủy (bắt buộc)"
                                  aria-label="Lý do hủy đơn"
                                  className="h-9 w-[220px] rounded-md border border-gray-300 px-3 text-sm text-gray-900 placeholder:text-gray-500"
                                />
                              )}
                              {form.orderAction === "reschedule-delivery" && (
                                <input
                                  type="datetime-local"
                                  value={form.newDeadline}
                                  onChange={(e) => setCallForm(item.id, { newDeadline: e.target.value })}
                                  aria-label="Ngày giờ giao mới"
                                  className="h-9 rounded-md border border-gray-300 px-3 text-sm text-gray-900"
                                />
                              )}
                              <button
                                type="button"
                                disabled={!durationValid || !orderActionValid || busyCall !== null}
                                onClick={async () => {
                                  // Điều chỉnh chỉ gửi khi khác 'none'; chi
                                  // tiết đi kèm đúng action (địa chỉ mới /
                                  // lý do hủy / mốc giao mới dạng ISO).
                                  const body: {
                                    assignmentId: string;
                                    result: CallResult;
                                    durationSeconds: number;
                                    note?: string;
                                    orderAction?: CallOrderAction;
                                    orderActionDetail?: string;
                                  } = {
                                    assignmentId: item.id,
                                    result: form.result,
                                    durationSeconds: durationNumber,
                                    ...(form.note.trim() === ""
                                      ? {}
                                      : { note: form.note.trim() }),
                                  };
                                  if (form.orderAction !== "none") {
                                    body.orderAction = form.orderAction;
                                    if (form.orderAction === "update-address") {
                                      body.orderActionDetail = form.newAddress.trim();
                                    } else if (form.orderAction === "cancel-order") {
                                      body.orderActionDetail = form.cancelReason.trim();
                                    } else if (form.orderAction === "reschedule-delivery") {
                                      body.orderActionDetail = new Date(
                                        form.newDeadline,
                                      ).toISOString();
                                    }
                                  }
                                  const data = (await postCall(
                                    "/api/call-logs",
                                    body,
                                    `log-${item.id}`,
                                  )) as CreateCallLogResponse | null;
                                  // Ghi kết quả xong thì máy tự chuyển
                                  // trạng thái từ 'Đang gọi' về 'Sẵn sàng';
                                  // chỉ tự nhảy cuộc tiếp theo khi trạng
                                  // thái sau khi ghi là 'Sẵn sàng'.
                                  if (data !== null) {
                                    if (data.orderAdjustment !== null) {
                                      setLoggedAdjustments((prev) => ({
                                        ...prev,
                                        [item.id]: data.orderAdjustment as {
                                          action: CallOrderAction;
                                          detail: string | null;
                                        },
                                      }));
                                    }
                                    if (data.cancelApproval !== null) {
                                      const approvalId =
                                        data.cancelApproval.id;
                                      setLoggedCancelRequests((prev) => ({
                                        ...prev,
                                        [item.id]: approvalId,
                                      }));
                                    }
                                    const statusAfterLog =
                                      agentStatus === "Đang gọi"
                                        ? "Sẵn sàng"
                                        : agentStatus;
                                    if (agentStatus === "Đang gọi") {
                                      setAgentStatus("Sẵn sàng");
                                    }
                                    if (statusAfterLog === "Sẵn sàng") {
                                      await fetchNextCall();
                                    }
                                  }
                                }}
                                className="flex h-9 items-center justify-center rounded-md bg-primary px-3 text-sm font-medium text-white disabled:opacity-50"
                              >
                                {busyCall === `log-${item.id}` ? "Đang ghi..." : "Ghi kết quả"}
                              </button>
                            </div>
                          )}
                          {item.status === "Hoàn thành" && (
                            <div className="flex flex-col gap-1">
                              <p className="text-sm text-gray-700">
                                {log
                                  ? `Kết quả: ${log.result} · ${log.durationSeconds} giây${log.note ? ` · ${log.note}` : ""}`
                                  : "Đã hoàn thành."}
                              </p>
                              {adjustmentText !== null && (
                                <p className="text-sm font-medium text-gray-900">
                                  {adjustmentText}
                                </p>
                              )}
                            </div>
                          )}
                          {item.status === "Đã hủy" && (
                            <p className="text-sm text-gray-700">
                              Đã hủy{item.cancelReason ? `: ${item.cancelReason}` : ""}.
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                {myDoneTodayAssignments.length > 0 && (
                  <div className="mt-4 rounded-lg border border-gray-200">
                    <button
                      type="button"
                      onClick={() => setDoneTodayOpen((prev) => !prev)}
                      className="flex h-10 w-full items-center justify-between px-3 text-sm font-semibold text-gray-900"
                    >
                      <span>Đã xong hôm nay ({myDoneTodayAssignments.length})</span>
                      <span className="text-xs font-medium text-gray-500">
                        {doneTodayOpen ? "Thu gọn" : "Mở ra"}
                      </span>
                    </button>
                    {doneTodayOpen && (
                      <div className="flex flex-col gap-1 border-t border-gray-100 px-3 py-2">
                        {myDoneTodayAssignments.map((item) => {
                          const log = callLogByAssignment.get(item.id);
                          return (
                            <p key={item.id} className="text-sm text-gray-700">
                              Đơn {item.orderId} · Kết quả:{" "}
                              {log?.result ?? "Hoàn thành"} ·{" "}
                              {log?.durationSeconds ?? 0} giây ·{" "}
                              {formatCallTimeVn(log?.createdAt)}
                            </p>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {callTab === "staff" && (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="flex flex-col gap-1 rounded-lg border border-gray-200 bg-white p-4">
                    <p className="text-sm font-medium text-gray-600">Tổng quan đội</p>
                    <p className="text-xl font-bold text-slate-900">{teamStats.total} cuộc</p>
                  </div>
                  <div className="flex flex-col gap-1 rounded-lg border border-gray-200 bg-white p-4">
                    <p className="text-sm font-medium text-gray-600">Thành công</p>
                    <p className="text-xl font-bold text-slate-900">{teamStats.success}</p>
                  </div>
                  <div className="flex flex-col gap-1 rounded-lg border border-gray-200 bg-white p-4">
                    <p className="text-sm font-medium text-gray-600">Thất bại</p>
                    <p className="text-xl font-bold text-slate-900">{teamStats.failed}</p>
                  </div>
                  <div className="flex flex-col gap-1 rounded-lg border border-gray-200 bg-white p-4">
                    <p className="text-sm font-medium text-gray-600">Tỷ lệ thành công</p>
                    <p className="text-xl font-bold text-slate-900">{teamStats.rate}%</p>
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-sm font-semibold text-gray-900">NHÂN VIÊN</p>
                  <Table
                    columns={staffColumns}
                    rows={staffRows}
                    rowKey={(row) => row.name}
                    emptyText="Chưa có nhân viên được giao đơn"
                    bare
                  />
                </div>
              </>
            )}
          </>
        )}
      </div>
      )}

      {pageTab === "history" && (
      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
        <div className="flex h-11 items-center px-4">
          <p className="text-sm font-semibold text-gray-900">Lịch sử liên hệ gần đây</p>
        </div>
        {callsError !== null ? (
          <p className="px-4 py-6 text-sm text-gray-700">
            {callsError === "unauthorized" ? (
              <>
                Phiên đăng nhập đã hết hạn.{" "}
                <Link href="/api/auth/login" className="font-medium text-red-700 underline">
                  Đăng nhập lại
                </Link>{" "}
                để xem lịch sử liên hệ từ API.
              </>
            ) : (
              "Không tải được lịch sử liên hệ. Tải lại trang để thử lại."
            )}
          </p>
        ) : (
          <>
            <Table
              columns={historyColumns}
              rows={historyPaged}
              rowKey={(row, index) => `${row.time}-${row.customer}-${index}`}
              emptyText="Chưa có lịch sử liên hệ. Ghi nhật ký cuộc gọi ở tab Cuộc gọi để hiển thị ở đây."
              bare
            />
            <div className="border-t">
              <Pagination page={historySafePage} totalPages={historyTotalPages} onPageChange={setHistoryPage} range={historyRange} />
            </div>
          </>
        )}
      </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Tạo ticket hủy / hoàn đơn"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="flex h-9 items-center justify-center rounded-md border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={submitTicket}
              disabled={!formCustomer.trim() || !formOrderId.trim() || !formContent.trim() || busyTicket !== null}
              className="flex h-9 items-center justify-center rounded-md bg-primary px-3 text-sm font-medium text-white disabled:opacity-50"
            >
              {busyTicket === "create" ? "Đang tạo..." : "Tạo ticket"}
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ticket-customer" className="text-sm font-medium text-gray-700">Khách hàng</label>
            <input
              id="ticket-customer"
              type="text"
              value={formCustomer}
              onChange={(e) => setFormCustomer(e.target.value)}
              placeholder="Ví dụ: KH-033"
              className="h-10 rounded-md border border-gray-300 px-3 text-sm text-gray-900 placeholder:text-gray-500"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ticket-order" className="text-sm font-medium text-gray-700">Mã đơn</label>
            <input
              id="ticket-order"
              type="text"
              value={formOrderId}
              onChange={(e) => setFormOrderId(e.target.value)}
              placeholder="Ví dụ: DH-1044"
              className="h-10 rounded-md border border-gray-300 px-3 text-sm text-gray-900 placeholder:text-gray-500"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ticket-type" className="text-sm font-medium text-gray-700">Loại yêu cầu</label>
            <select
              id="ticket-type"
              value={formType}
              onChange={(e) => setFormType(e.target.value as TicketType)}
              className="h-10 rounded-md border border-gray-300 px-3 text-sm text-gray-700"
            >
              {APPROVAL_TICKET_TYPES.map((type) => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
            <p className="text-xs text-gray-500">
              Ticket vào hàng chờ duyệt, Quản lý hoặc Quản trị viên duyệt rồi tự áp lên đơn.
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ticket-channel" className="text-sm font-medium text-gray-700">Kênh</label>
            <select
              id="ticket-channel"
              value={formChannel}
              onChange={(e) => setFormChannel(e.target.value as TicketChannel)}
              className="h-10 rounded-md border border-gray-300 px-3 text-sm text-gray-700"
            >
              {TICKET_CHANNELS.map((channel) => (
                <option key={channel} value={channel}>{channel}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ticket-content" className="text-sm font-medium text-gray-700">Nội dung</label>
            <textarea
              id="ticket-content"
              value={formContent}
              onChange={(e) => setFormContent(e.target.value)}
              rows={3}
              className="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder:text-gray-500"
            />
          </div>
          {ticketFormError !== "" && (
            <p className="text-sm text-red-700">{ticketFormError}</p>
          )}
        </div>
      </Modal>
    </div>
  );
}
