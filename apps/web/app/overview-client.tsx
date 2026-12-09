// SPDX-License-Identifier: Apache-2.0
"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  ChevronRight,
  Clock,
  Package,
  ShoppingCart,
  Truck,
} from "lucide-react";
import { Pagination } from "@/components/ui/Pagination";
import { Table, type TableColumn } from "@/components/ui/Table";
import {
  CHART_COLORS,
  ChannelBars,
  DonutChart,
  RadarChart,
  RevenueChart,
  Sparkline,
  StockBars,
  formatCompactVnd,
  type DonutSlice,
} from "@/components/ui/charts";
import type {
  LowStockRow,
  LowTrustRow,
  MyCallRow,
  MyWorkRow,
  OpenTicketRow,
  OrderFlowState,
  OverviewKpi,
  OverviewRange,
  OverviewView,
  RecentOrderRow,
  SlaRiskRow,
} from "./overview-types";

type TaskTone = "red" | "amber" | "sky";

type TaskItem = {
  count: number;
  title: string;
  href: string;
  tone: TaskTone;
};

const TASK_TONE: Record<TaskTone, string> = {
  red: "border-red-200 bg-red-50 text-red-700",
  amber: "border-amber-200 bg-amber-50 text-amber-700",
  sky: "border-slate-200 bg-slate-50 text-slate-600",
};

const PAGE_SIZE = 5;

// Nhãn khoảng thời gian cho đoạn chọn Hôm nay / 7 ngày / 30 ngày.
const RANGE_SEGMENT_LABELS: Record<OverviewRange, string> = {
  today: "Hôm nay",
  "7d": "7 ngày",
  "30d": "30 ngày",
};

const KPI_ICONS: Record<
  NonNullable<OverviewKpi["icon"]>,
  { Icon: typeof Banknote; chip: string; sparkline: string }
> = {
  revenue: {
    Icon: Banknote,
    chip: "bg-[#FEF2F2] text-[#B91C1C]",
    sparkline: CHART_COLORS.red,
  },
  orders: {
    Icon: ShoppingCart,
    chip: "bg-[#F1F5F9] text-[#0F172A]",
    sparkline: CHART_COLORS.slate,
  },
  success: {
    Icon: CheckCircle2,
    chip: "bg-[#F0FDF4] text-[#15803D]",
    sparkline: CHART_COLORS.green,
  },
  urgent: {
    Icon: AlertTriangle,
    chip: "bg-[#FEF2F2] text-[#B91C1C]",
    sparkline: CHART_COLORS.red,
  },
  clock: {
    Icon: Clock,
    chip: "bg-[#FFFBEB] text-[#B45309]",
    sparkline: CHART_COLORS.amber,
  },
  truck: {
    Icon: Truck,
    chip: "bg-[#F1F5F9] text-[#0F172A]",
    sparkline: CHART_COLORS.slate,
  },
  alert: {
    Icon: AlertTriangle,
    chip: "bg-[#FEF2F2] text-[#B91C1C]",
    sparkline: CHART_COLORS.red,
  },
  package: {
    Icon: Package,
    chip: "bg-[#F1F5F9] text-[#0F172A]",
    sparkline: CHART_COLORS.slate,
  },
};

// Gộp 9 trạng thái đơn thành 5 lát của biểu đồ tròn.
function donutSlicesFromFlow(flowStates: OrderFlowState[]): DonutSlice[] {
  const groups: { label: string; color: string; states: string[] }[] = [
    { label: "Đã giao", color: CHART_COLORS.green, states: ["Đã giao", "Hoàn"] },
    { label: "Đang giao", color: CHART_COLORS.slate, states: ["Đang giao"] },
    {
      label: "Chờ xử lý",
      color: CHART_COLORS.amber,
      states: ["Chờ kho", "Đang đóng gói", "Chờ điều xe"],
    },
    { label: "Mới tạo", color: CHART_COLORS.red, states: ["Mới tạo", "Đã kiểm tra"] },
    { label: "Đã hủy", color: CHART_COLORS.faint, states: ["Hủy"] },
  ];
  return groups
    .map((group) => ({
      label: group.label,
      color: group.color,
      value: flowStates
        .filter((state) => group.states.includes(state.label))
        .reduce((sum, state) => sum + state.count, 0),
    }))
    .filter((slice) => slice.value > 0);
}

const ORDER_STATUS_PILL: Record<string, string> = {
  "Đã giao": "bg-[#F0FDF4] text-[#15803D]",
  Hoàn: "bg-[#F0FDF4] text-[#15803D]",
  "Đang giao": "bg-[#F1F5F9] text-[#0F172A]",
  "Chờ kho": "bg-[#FFFBEB] text-[#B45309]",
  "Đang đóng gói": "bg-[#FFFBEB] text-[#B45309]",
  "Chờ điều xe": "bg-[#FFFBEB] text-[#B45309]",
  "Mới tạo": "bg-[#FEF2F2] text-[#B91C1C]",
  "Đã kiểm tra": "bg-[#FEF2F2] text-[#B91C1C]",
  Hủy: "bg-[#F1F5F9] text-[#64748B]",
};

const TRUST_BAR_COLOR: Record<
  NonNullable<RecentOrderRow["level"]>,
  string
> = {
  "Tin cậy cao": CHART_COLORS.green,
  "Cần lưu ý": CHART_COLORS.amber,
  "Rủi ro cao": CHART_COLORS.red,
};

const RECENT_COLUMNS: TableColumn<RecentOrderRow>[] = [
  {
    key: "id",
    header: "Mã đơn",
    render: (row) => (
      <span className="font-mono text-[13px] font-medium text-slate-900">
        {row.id}
      </span>
    ),
  },
  {
    key: "customer",
    header: "Khách hàng",
    render: (row) => (
      <span className="font-medium text-slate-900">{row.customer}</span>
    ),
  },
  {
    key: "product",
    header: "Sản phẩm",
    render: (row) => <span className="text-slate-700">{row.product}</span>,
  },
  {
    key: "trust",
    header: "Tin cậy địa chỉ",
    render: (row) =>
      row.trust === null || row.level === null ? (
        <span className="text-slate-400">-</span>
      ) : (
        <span className="flex items-center gap-2">
          <span className="font-semibold tabular-nums text-slate-900">
            {row.trust}
          </span>
          <span className="block h-1.5 w-[52px] overflow-hidden rounded-full bg-[#F1F5F9]">
            <span
              className="block h-full rounded-full"
              style={{
                width: `${Math.max(0, Math.min(100, row.trust))}%`,
                backgroundColor: TRUST_BAR_COLOR[row.level],
              }}
            />
          </span>
        </span>
      ),
  },
  {
    key: "status",
    header: "Trạng thái",
    render: (row) => (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${ORDER_STATUS_PILL[row.status] ?? "bg-[#F1F5F9] text-slate-700"}`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-current" />
        {row.status}
      </span>
    ),
  },
  {
    key: "total",
    header: "Giá trị",
    headerClassName: "text-right",
    cellClassName: "text-right",
    render: (row) => (
      <span className="font-semibold tabular-nums text-slate-900">
        {formatVnd(row.total)}
      </span>
    ),
  },
];

const SLA_COLUMNS: TableColumn<SlaRiskRow>[] = [
  { key: "id", header: "Mã đơn", render: (row) => row.id, cellClassName: "text-xs font-medium text-gray-900", headerClassName: "w-[109px]" },
  { key: "customer", header: "Khách hàng", render: (row) => row.customer, cellClassName: "text-xs text-gray-700", headerClassName: "w-[149px]" },
  { key: "status", header: "Trạng thái", render: (row) => row.status, cellClassName: "text-xs text-gray-700", headerClassName: "w-[169px]" },
  { key: "deadline", header: "Mốc giao hẹn", render: (row) => row.deadline, cellClassName: "text-xs text-gray-700", headerClassName: "w-[139px]" },
  { key: "risk", header: "Nguy cơ", render: (row) => row.risk, cellClassName: "text-xs text-red-700", headerClassName: "w-[299px]" },
  { key: "action", header: "Hành động gợi ý", render: (row) => row.action, cellClassName: "text-xs text-gray-700", headerClassName: "w-[288px]" },
];

const LOW_TRUST_COLUMNS: TableColumn<LowTrustRow>[] = [
  { key: "id", header: "Mã đơn", render: (row) => row.id, cellClassName: "text-xs font-medium text-gray-900" },
  { key: "customer", header: "Khách hàng", render: (row) => row.customer, cellClassName: "text-xs text-gray-700" },
  { key: "trust", header: "Độ tin cậy", render: (row) => `${row.trust}/100`, cellClassName: "text-xs font-medium text-red-700" },
  { key: "deadline", header: "Mốc giao hẹn", render: (row) => row.deadline, cellClassName: "text-xs text-gray-700" },
];

const MY_WORK_COLUMNS: TableColumn<MyWorkRow>[] = [
  { key: "orderId", header: "Mã đơn", render: (row) => row.orderId, cellClassName: "text-xs font-medium text-gray-900" },
  { key: "customer", header: "Khách hàng", render: (row) => row.customer, cellClassName: "text-xs text-gray-700" },
  { key: "orderState", header: "Trạng thái đơn", render: (row) => row.orderState, cellClassName: "text-xs text-gray-700" },
  { key: "status", header: "Phân đơn", render: (row) => row.status, cellClassName: "text-xs text-gray-700" },
];

const MY_CALL_COLUMNS: TableColumn<MyCallRow>[] = [
  { key: "orderId", header: "Mã đơn", render: (row) => row.orderId, cellClassName: "text-xs font-medium text-gray-900" },
  { key: "customer", header: "Khách hàng", render: (row) => row.customer, cellClassName: "text-xs text-gray-700" },
  { key: "status", header: "Trạng thái", render: (row) => row.status, cellClassName: "text-xs text-gray-700" },
];

const TICKET_COLUMNS: TableColumn<OpenTicketRow>[] = [
  { key: "id", header: "Mã ticket", render: (row) => row.id, cellClassName: "text-xs font-medium text-gray-900" },
  { key: "customer", header: "Khách hàng", render: (row) => row.customer, cellClassName: "text-xs text-gray-700" },
  { key: "orderId", header: "Mã đơn", render: (row) => row.orderId, cellClassName: "text-xs text-gray-700" },
  { key: "type", header: "Loại", render: (row) => row.type, cellClassName: "text-xs text-gray-700" },
  { key: "status", header: "Trạng thái", render: (row) => row.status, cellClassName: "text-xs text-gray-700" },
];

function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat("vi-VN").format(amount)} đ`;
}

function SectionCard({
  title,
  right,
  children,
}: {
  title: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[16px] border border-[#E2E8F0] bg-white p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <h2 className="text-[15px] font-semibold text-slate-900">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

// Tổng quan là trang chủ của từng role: mục nào là null trong view thì
// ẩn hẳn, chỉ hiện mục phục vụ công việc của role đó.
export default function OverviewClient({ view }: { view: OverviewView }) {
  const [slaPage, setSlaPage] = useState(1);
  const [lowTrustPage, setLowTrustPage] = useState(1);

  // Nhiệm vụ cần làm ngay, gộp từ mọi nguồn và sắp theo số lượng giảm
  // dần. Chỉ đếm được khi đã có số liệu; nhóm tải lỗi thì bỏ qua.
  const tasks: TaskItem[] = useMemo(() => {
    const items: TaskItem[] = [];
    if (view.slaRows !== null && view.slaRows.length > 0) {
      items.push({
        count: view.slaRows.length,
        title: "Đơn có nguy cơ trễ hẹn",
        href: "/orders",
        tone: "red",
      });
    }
    if (view.lowTrustRows !== null && view.lowTrustRows.length > 0) {
      items.push({
        count: view.lowTrustRows.length,
        title: "Địa chỉ tin cậy thấp cần kiểm tra",
        href: "/address-split",
        tone: "red",
      });
    }
    if (view.approvalRows !== null && view.pendingTotal > 0) {
      items.push({
        count: view.pendingTotal,
        title: "Yêu cầu chờ duyệt",
        href: "/workspace/approvals",
        tone: "amber",
      });
    }
    if (view.lowStock !== null && view.lowStock.total > 0) {
      items.push({
        count: view.lowStock.total,
        title: "Mặt hàng sắp hết",
        href: "/warehouse",
        tone: "amber",
      });
    }
    if (view.myWork !== null && view.myWork.waiting > 0) {
      items.push({
        count: view.myWork.waiting,
        title: "Việc của tôi đang chờ",
        href: "/warehouse/my-work",
        tone: "sky",
      });
    }
    if (view.myCalls !== null && view.myCalls.waiting > 0) {
      items.push({
        count: view.myCalls.waiting,
        title: "Cuộc gọi chờ xử lý",
        href: "/customer-care",
        tone: "sky",
      });
    }
    if (view.myTickets !== null) {
      const open =
        view.myTickets.fresh +
        view.myTickets.inProgress +
        view.myTickets.waitingCustomer;
      if (open > 0) {
        items.push({
          count: open,
          title: "Ticket đang mở",
          href: "/customer-care",
          tone: "sky",
        });
      }
    }
    if (view.pendingReturns !== null && view.pendingReturns > 0) {
      items.push({
        count: view.pendingReturns,
        title: "Đơn hoàn hàng chờ xử lý",
        href: "/customer-care",
        tone: "sky",
      });
    }
    return items.sort((a, b) => b.count - a.count);
  }, [
    view.slaRows,
    view.lowTrustRows,
    view.approvalRows,
    view.pendingTotal,
    view.lowStock,
    view.myWork,
    view.myCalls,
    view.myTickets,
    view.pendingReturns,
  ]);

  const slaList = view.slaRows ?? [];
  const slaTotalPages = Math.max(1, Math.ceil(slaList.length / PAGE_SIZE));
  const slaSafePage = Math.min(slaPage, slaTotalPages);
  const slaRows = slaList.slice(
    (slaSafePage - 1) * PAGE_SIZE,
    slaSafePage * PAGE_SIZE,
  );

  const lowTrustList = view.lowTrustRows ?? [];
  const lowTrustTotalPages = Math.max(
    1,
    Math.ceil(lowTrustList.length / PAGE_SIZE),
  );
  const lowTrustSafePage = Math.min(lowTrustPage, lowTrustTotalPages);
  const lowTrustRows = lowTrustList.slice(
    (lowTrustSafePage - 1) * PAGE_SIZE,
    lowTrustSafePage * PAGE_SIZE,
  );

  const hasRevenue = view.revenueChart !== null;
  const hasDonut = view.flowStates !== null;
  const donutSlices =
    view.flowStates === null ? null : donutSlicesFromFlow(view.flowStates);
  const donutTotal =
    donutSlices === null
      ? 0
      : donutSlices.reduce((sum, slice) => sum + slice.value, 0);
  const radarAxes =
    view.dxSummary === null
      ? null
      : [
          {
            key: "H",
            label: "Con người",
            value: view.dxSummary.h,
            color: CHART_COLORS.red,
          },
          {
            key: "P",
            label: "Quy trình",
            value: view.dxSummary.p,
            color: CHART_COLORS.slate,
          },
          {
            key: "D",
            label: "Dữ liệu",
            value: view.dxSummary.d,
            color: CHART_COLORS.green,
          },
          {
            key: "I",
            label: "Trí tuệ",
            value: view.dxSummary.i,
            color: CHART_COLORS.amber,
          },
        ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
          Tổng quan điều hành
        </h1>
        <div
          className="flex items-center gap-1 rounded-full bg-[#F1F5F9] p-1"
          role="group"
          aria-label="Khoảng thời gian"
        >
          {(Object.keys(RANGE_SEGMENT_LABELS) as OverviewRange[]).map(
            (key) => (
              <Link
                key={key}
                href={`/?range=${key}`}
                aria-current={view.range === key ? "true" : undefined}
                className={
                  view.range === key
                    ? "rounded-full bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white"
                    : "rounded-full px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                }
              >
                {RANGE_SEGMENT_LABELS[key]}
              </Link>
            ),
          )}
        </div>
      </div>

      {view.loadWarnings.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Không tải được: {view.loadWarnings.join(", ")}. Một số số liệu có
          thể không hiện đủ.
        </div>
      )}

      {tasks.length > 0 && (
        <SectionCard title="Cần xử lý ngay">
          <div className="flex flex-col gap-2.5">
            {tasks.map((task) => (
              <Link
                key={task.href}
                href={task.href}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3 transition-colors hover:border-slate-300 hover:bg-slate-50"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-8 min-w-8 items-center justify-center rounded-full border px-2 text-sm font-semibold tabular-nums ${TASK_TONE[task.tone]}`}
                  >
                    {task.count}
                  </span>
                  <span className="text-sm font-medium text-slate-800">
                    {task.title}
                  </span>
                </span>
                <ChevronRight
                  className="h-4 w-4 shrink-0 text-slate-400"
                  aria-hidden
                />
              </Link>
            ))}
          </div>
        </SectionCard>
      )}

      {view.kpis !== null && view.kpis.length > 0 && (
        <div
          className={`grid grid-cols-2 gap-3 ${
            view.kpis.length >= 5
              ? "sm:grid-cols-3 xl:grid-cols-5"
              : "lg:grid-cols-4"
          }`}
        >
          {view.kpis.map((kpi) => {
            const icon =
              kpi.icon === undefined ? null : KPI_ICONS[kpi.icon];
            return (
              <div
                key={kpi.label}
                className="flex flex-col gap-3 rounded-[16px] border border-[#E2E8F0] bg-white p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  {icon === null ? (
                    <span />
                  ) : (
                    <span
                      className={`flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full ${icon.chip}`}
                    >
                      <icon.Icon size={18} strokeWidth={1.8} />
                    </span>
                  )}
                  {kpi.deltaLabel !== undefined && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        kpi.deltaGood === false
                          ? "bg-[#FEF2F2] text-[#B91C1C]"
                          : "bg-[#F0FDF4] text-[#15803D]"
                      }`}
                    >
                      {kpi.deltaLabel}
                    </span>
                  )}
                </div>
                <div>
                  <p className="text-sm font-medium text-slate-600">
                    {kpi.label}
                  </p>
                  <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                    {kpi.display ?? kpi.value}
                  </p>
                  {kpi.subLabel !== undefined && (
                    <p className="mt-0.5 text-xs text-slate-500">
                      {kpi.subLabel}
                    </p>
                  )}
                </div>
                {kpi.series !== undefined && icon !== null && (
                  <div className="flex justify-end">
                    <Sparkline points={kpi.series} stroke={icon.sparkline} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {(hasRevenue || hasDonut) && (
        <div className="flex flex-col gap-4 xl:flex-row">
          {hasRevenue && (
            <section className="min-w-0 rounded-[16px] border border-[#E2E8F0] bg-white p-5 xl:flex-[1.9]">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <h2 className="text-[15px] font-semibold text-slate-900">
                  Doanh thu và đơn hàng
                </h2>
                <div className="flex items-center gap-4 text-xs font-medium text-slate-600">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#EF4444]" />
                    Doanh thu
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#64748B]" />
                    Số đơn
                  </span>
                </div>
              </div>
              <RevenueChart points={view.revenueChart ?? []} />
            </section>
          )}
          {hasDonut && (
            <section className="min-w-0 rounded-[16px] border border-[#E2E8F0] bg-white p-5 xl:flex-1">
              <h2 className="mb-4 text-[15px] font-semibold text-slate-900">
                Trạng thái đơn
              </h2>
              {donutSlices !== null && donutTotal > 0 ? (
                <DonutChart slices={donutSlices} />
              ) : (
                <p className="py-10 text-center text-sm text-slate-500">
                  Không có đơn nào.
                </p>
              )}
            </section>
          )}
        </div>
      )}

      {(view.channelRows !== null ||
        view.dxSummary !== null ||
        view.lowStock !== null) && (
        <div className="flex flex-col gap-4 xl:flex-row">
          {view.channelRows !== null && (
            <section className="min-w-0 flex-1 rounded-[16px] border border-[#E2E8F0] bg-white p-5">
              <h2 className="mb-4 text-[15px] font-semibold text-slate-900">
                Đơn theo kênh
              </h2>
              {view.channelRows.length > 0 ? (
                <ChannelBars rows={view.channelRows} />
              ) : (
                <p className="py-6 text-center text-sm text-slate-500">
                  Không có đơn nào trong khoảng này.
                </p>
              )}
            </section>
          )}
          {view.dxSummary !== null && (
            <section className="min-w-0 flex-1 rounded-[16px] border border-[#E2E8F0] bg-white p-5">
              <div className="mb-4 flex items-start justify-between gap-3">
                <h2 className="text-[15px] font-semibold text-slate-900">
                  DX-Score
                </h2>
                <span className="rounded-full bg-[#F0FDF4] px-2.5 py-1 text-xs font-semibold text-[#15803D]">
                  {view.dxSummary.total}/100
                </span>
              </div>
              {radarAxes !== null && <RadarChart axes={radarAxes} />}
              <ul className="mt-4 flex flex-col gap-2">
                {radarAxes !== null &&
                  radarAxes.map((axis) => (
                    <li
                      key={axis.key}
                      className="flex items-center justify-between gap-3 text-sm"
                    >
                      <span className="flex items-center gap-2 text-slate-700">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: axis.color }}
                        />
                        {axis.key} - {axis.label}
                      </span>
                      <span className="font-semibold tabular-nums text-slate-900">
                        {axis.value}
                      </span>
                    </li>
                  ))}
              </ul>
              {view.dxSummary.d1Note !== undefined && (
                <p className="mt-4 border-t border-[#E2E8F0] pt-3 text-xs leading-relaxed text-slate-500">
                  {view.dxSummary.d1Note}
                </p>
              )}
            </section>
          )}
          {view.lowStock !== null && (
            <section className="min-w-0 flex-1 rounded-[16px] border border-[#E2E8F0] bg-white p-5">
              <div className="mb-4 flex items-start justify-between gap-3">
                <h2 className="text-[15px] font-semibold text-slate-900">
                  Tồn kho cần chú ý ({view.lowStock.total})
                </h2>
                <Link
                  href="/warehouse"
                  className="text-xs font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
                >
                  Xem tồn kho
                </Link>
              </div>
              {view.lowStock.rows.length > 0 ? (
                <StockBars rows={view.lowStock.rows} />
              ) : (
                <p className="py-6 text-center text-sm text-slate-500">
                  Không có mặt hàng nào sắp hết.
                </p>
              )}
            </section>
          )}
        </div>
      )}

      {(view.ticketCard !== null || view.systemCard !== null) && (
        <div className="flex flex-col gap-4 xl:flex-row">
          {view.ticketCard !== null && (
            <div className="min-w-0 flex-1">
              <SectionCard
                title={`Ticket (${view.ticketCard.total})`}
                right={
                  <Link
                    href="/ticket-queue"
                    className="text-xs font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
                  >
                    Mở hàng chờ duyệt
                  </Link>
                }
              >
                {view.ticketCard.rows.length > 0 ? (
                  <ul className="flex flex-col gap-2">
                    {view.ticketCard.rows.map((ticket) => (
                      <li
                        key={ticket.id}
                        className="flex items-center justify-between gap-3 text-sm"
                      >
                        <span className="text-slate-700">
                          {ticket.id} - {ticket.type} {ticket.orderId}
                        </span>
                        <span className="rounded-full bg-[#FEF2F2] px-2.5 py-1 text-xs font-semibold text-[#B91C1C]">
                          {ticket.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="py-6 text-center text-sm text-slate-500">
                    Không có ticket chờ duyệt.
                  </p>
                )}
              </SectionCard>
            </div>
          )}
          {view.systemCard !== null && (
            <div className="min-w-0 flex-1">
              <SectionCard title="Hệ thống">
                <ul className="flex flex-col gap-2">
                  <li className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-slate-700">Vai trò</span>
                    <span className="font-semibold tabular-nums text-slate-900">
                      {view.systemCard.roles}
                    </span>
                  </li>
                  {view.systemCard.users !== null && (
                    <li className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-slate-700">Tài khoản demo</span>
                      <span className="font-semibold tabular-nums text-slate-900">
                        {view.systemCard.users}
                      </span>
                    </li>
                  )}
                  {view.systemCard.items !== null && (
                    <li className="flex items-center justify-between gap-3 text-sm">
                      <Link
                        href="/warehouse"
                        className="text-slate-700 hover:text-slate-900 hover:underline"
                      >
                        Mặt hàng tồn kho
                      </Link>
                      <span className="font-semibold tabular-nums text-slate-900">
                        {view.systemCard.items}
                      </span>
                    </li>
                  )}
                  {view.systemCard.indicators !== null && (
                    <li className="flex items-center justify-between gap-3 text-sm">
                      <Link
                        href="/workspace/analytics"
                        className="text-slate-700 hover:text-slate-900 hover:underline"
                      >
                        Chỉ số BI
                      </Link>
                      <span className="font-semibold tabular-nums text-slate-900">
                        {view.systemCard.indicators}
                      </span>
                    </li>
                  )}
                  {view.systemCard.tickets !== null && (
                    <li className="flex items-center justify-between gap-3 text-sm">
                      <Link
                        href="/ticket-queue"
                        className="text-slate-700 hover:text-slate-900 hover:underline"
                      >
                        Ticket
                      </Link>
                      <span className="font-semibold tabular-nums text-slate-900">
                        {view.systemCard.tickets}
                      </span>
                    </li>
                  )}
                </ul>
              </SectionCard>
            </div>
          )}
        </div>
      )}

      {view.recentOrders !== null && (
        <SectionCard
          title="Đơn hàng gần đây"
          right={
            <Link
              href="/orders"
              className="text-xs font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
            >
              Mở danh sách đơn
            </Link>
          }
        >
          {view.recentOrders.length > 0 ? (
            <Table
              bare
              columns={RECENT_COLUMNS}
              rows={view.recentOrders}
              rowKey={(row) => row.id}
              emptyText="Không có đơn nào."
            />
          ) : (
            <p className="py-6 text-center text-sm text-slate-500">
              Không có đơn nào.
            </p>
          )}
        </SectionCard>
      )}

      {view.approvalRows !== null && (
        <SectionCard title={`Chờ duyệt (${view.pendingTotal})`}>
          {view.approvalRows.map((item) => (
            <div key={item.label} className="flex items-center gap-2 py-1">
              <p className="min-w-0 flex-1 text-[13px] text-gray-700">
                {item.label}
              </p>
              <p className="text-sm font-semibold text-gray-900 tabular-nums">
                {item.count}
              </p>
              <Link
                href="/workspace/approvals"
                className="whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-primary"
              >
                Xem hàng đợi
              </Link>
            </div>
          ))}
        </SectionCard>
      )}

      {view.guardrailRows !== null && (
        <SectionCard title={`Rào chắn hôm nay (${view.guardrailTotal})`}>
          {view.guardrailRows.map((item) => (
            <div key={item.label} className="flex items-center gap-2 py-1">
              <p className="min-w-0 flex-1 text-[13px] text-gray-700">
                {item.label}
              </p>
              <p
                className={`text-sm font-semibold tabular-nums ${item.count > 0 ? "text-red-700" : "text-slate-400"}`}
              >
                {item.count}
              </p>
            </div>
          ))}
        </SectionCard>
      )}

      {view.biWarnings !== null && (
        <SectionCard
          title={`Cảnh báo BI (${view.biWarnings.length})`}
          right={
            <Link
              href="/workspace/analytics"
              className="text-xs font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
            >
              Mở phân tích
            </Link>
          }
        >
          {view.biWarnings.length === 0 ? (
            <p className="text-sm text-slate-500">Không có cảnh báo nào.</p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
              {view.biWarnings.map((warning) => {
                const isStock = warning.title
                  .toLowerCase()
                  .includes("tồn kho");
                const isReturn = warning.title.toLowerCase().includes("hoàn");
                const badgeClass = isReturn
                  ? "bg-red-50 text-red-700"
                  : isStock
                    ? "bg-amber-50 text-amber-800"
                    : "bg-slate-50 text-slate-700";
                const badgeLabel = isReturn
                  ? "Hoàn hàng"
                  : isStock
                    ? "Tồn kho"
                    : "Nhu cầu";
                return (
                  <div
                    key={warning.key}
                    className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3"
                  >
                    <span
                      className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${badgeClass}`}
                    >
                      {badgeLabel}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-medium text-slate-900">
                        {warning.title}
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                        {warning.detail}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>
      )}

      {view.slaRows !== null && (
        <section
          aria-label="Đơn có nguy cơ trễ hẹn"
          className="overflow-hidden rounded-[16px] border border-[#E2E8F0] bg-white"
        >
          <h2 className="flex h-11 items-center border-b border-[#E2E8F0] px-5 text-[15px] font-semibold text-slate-900">
            Đơn có nguy cơ trễ hẹn ({slaList.length})
          </h2>
          <Table
            bare
            columns={SLA_COLUMNS}
            rows={slaRows}
            rowKey={(row) => row.id}
            emptyText="Không có đơn nào có nguy cơ trễ hẹn."
          />
          <div className="border-t border-[#E2E8F0]">
            <Pagination
              page={slaSafePage}
              totalPages={slaTotalPages}
              onPageChange={setSlaPage}
              range={{
                end: Math.min(slaSafePage * PAGE_SIZE, slaList.length),
                start:
                  slaList.length === 0
                    ? 0
                    : (slaSafePage - 1) * PAGE_SIZE + 1,
                total: slaList.length,
              }}
            />
          </div>
        </section>
      )}

      {view.lowTrustRows !== null && (
        <section
          aria-label="Địa chỉ tin cậy thấp"
          className="overflow-hidden rounded-[16px] border border-[#E2E8F0] bg-white"
        >
          <div className="flex h-11 items-center justify-between border-b border-[#E2E8F0] px-5">
            <h2 className="text-[15px] font-semibold text-slate-900">
              Địa chỉ tin cậy thấp chờ xác nhận ({lowTrustList.length})
            </h2>
            <Link
              href="/address-split"
              className="whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-primary"
            >
              Xem phân tách địa chỉ
            </Link>
          </div>
          <Table
            bare
            columns={LOW_TRUST_COLUMNS}
            rows={lowTrustRows}
            rowKey={(row) => row.id}
            emptyText="Không có đơn địa chỉ tin cậy thấp."
          />
          <div className="border-t border-[#E2E8F0]">
            <Pagination
              page={lowTrustSafePage}
              totalPages={lowTrustTotalPages}
              onPageChange={setLowTrustPage}
              range={{
                end: Math.min(lowTrustSafePage * PAGE_SIZE, lowTrustList.length),
                start:
                  lowTrustList.length === 0
                    ? 0
                    : (lowTrustSafePage - 1) * PAGE_SIZE + 1,
                total: lowTrustList.length,
              }}
            />
          </div>
        </section>
      )}

      {view.fleetVehicles !== null && view.fleetDrivers !== null && (
        <div className="flex flex-col gap-4 xl:flex-row">
          <SectionCard title={`Xe sẵn sàng (${view.fleetVehicles.length})`}>
            {view.fleetVehicles.length === 0 ? (
              <p className="text-sm text-slate-500">
                Không có xe nào sẵn sàng.
              </p>
            ) : (
              view.fleetVehicles.map((vehicle) => (
                <div
                  key={vehicle.id}
                  className="flex items-center gap-2 py-1"
                >
                  <p className="min-w-0 flex-1 text-[13px] font-medium text-gray-900">
                    {vehicle.plate}
                  </p>
                  <p className="text-xs text-gray-700">{vehicle.type}</p>
                </div>
              ))
            )}
          </SectionCard>
          <SectionCard title={`Tài xế sẵn sàng (${view.fleetDrivers.length})`}>
            {view.fleetDrivers.length === 0 ? (
              <p className="text-sm text-slate-500">
                Không có tài xế nào sẵn sàng.
              </p>
            ) : (
              view.fleetDrivers.map((driver) => (
                <div key={driver.id} className="flex items-center gap-2 py-1">
                  <p className="min-w-0 flex-1 text-[13px] font-medium text-gray-900">
                    {driver.name}
                  </p>
                  <p className="text-xs text-gray-700">{driver.phone}</p>
                </div>
              ))
            )}
          </SectionCard>
        </div>
      )}

      {view.myWork !== null && (
        <section
          aria-label="Việc của tôi"
          className="overflow-hidden rounded-[16px] border border-[#E2E8F0] bg-white"
        >
          <div className="flex h-11 items-center justify-between border-b border-[#E2E8F0] px-5">
            <h2 className="text-[15px] font-semibold text-slate-900">
              Việc của tôi - đang chờ ({view.myWork.waiting}), đang đóng gói (
              {view.myWork.packing})
            </h2>
            <Link
              href="/warehouse/my-work"
              className="whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-primary"
            >
              Xem hàng đợi kho
            </Link>
          </div>
          <Table
            bare
            columns={MY_WORK_COLUMNS}
            rows={view.myWork.rows}
            rowKey={(row) => row.orderId}
            emptyText="Không có đơn nào được giao cho bạn."
          />
        </section>
      )}

      {view.myCalls !== null && (
        <section
          aria-label="Cuộc gọi của tôi"
          className="overflow-hidden rounded-[16px] border border-[#E2E8F0] bg-white"
        >
          <div className="flex h-11 items-center justify-between border-b border-[#E2E8F0] px-5">
            <h2 className="text-[15px] font-semibold text-slate-900">
              Cuộc gọi của tôi - chờ xử lý ({view.myCalls.waiting}), đang xử
              lý ({view.myCalls.inProgress})
            </h2>
            <Link
              href="/customer-care"
              className="whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-primary"
            >
              Xem chăm sóc khách hàng
            </Link>
          </div>
          <Table
            bare
            columns={MY_CALL_COLUMNS}
            rows={view.myCalls.rows}
            rowKey={(row) => row.orderId}
            emptyText="Không có cuộc gọi nào được giao cho bạn."
          />
        </section>
      )}

      {view.myTickets !== null && (
        <section
          aria-label="Ticket đang mở"
          className="overflow-hidden rounded-[16px] border border-[#E2E8F0] bg-white"
        >
          <div className="flex h-11 items-center justify-between border-b border-[#E2E8F0] px-5">
            <h2 className="text-[15px] font-semibold text-slate-900">
              Ticket đang mở - mới ({view.myTickets.fresh}), đang xử lý (
              {view.myTickets.inProgress}), chờ khách (
              {view.myTickets.waitingCustomer})
            </h2>
            <Link
              href="/customer-care"
              className="whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-primary"
            >
              Xem chăm sóc khách hàng
            </Link>
          </div>
          <Table
            bare
            columns={TICKET_COLUMNS}
            rows={view.myTickets.rows}
            rowKey={(row) => row.id}
            emptyText="Không có ticket đang mở."
          />
        </section>
      )}

      {view.pendingReturns !== null && (
        <SectionCard title={`Đơn hoàn hàng chờ xử lý (${view.pendingReturns})`}>
          {view.pendingReturns === 0 ? (
            <p className="text-sm text-slate-500">
              Không có đơn hoàn hàng chờ xử lý.
            </p>
          ) : (
            <Link
              href="/customer-care"
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-800 hover:text-slate-900 hover:underline"
            >
              Xem chăm sóc khách hàng
              <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden />
            </Link>
          )}
        </SectionCard>
      )}
    </div>
  );
}
