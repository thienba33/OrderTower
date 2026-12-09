// SPDX-License-Identifier: Apache-2.0
"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Pagination } from "@/components/ui/Pagination";
import { Table, type TableColumn } from "@/components/ui/Table";
import type {
  BiWarningRow,
  FleetDriverRow,
  FleetVehicleRow,
  LowStockRow,
  LowTrustRow,
  MyCallRow,
  MyWorkRow,
  OpenTicketRow,
  OverviewView,
  SlaRiskRow,
} from "./overview-types";

const SLA_PAGE_SIZE = 5;
const LOW_TRUST_PAGE_SIZE = 5;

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

const LOW_STOCK_COLUMNS: TableColumn<LowStockRow>[] = [
  { key: "sku", header: "Mã hàng", render: (row) => row.sku, cellClassName: "text-xs font-medium text-gray-900" },
  { key: "name", header: "Tên hàng", render: (row) => row.name, cellClassName: "text-xs text-gray-700" },
  { key: "stock", header: "Tồn kho", render: (row) => `${row.stock} ${row.unit}`, cellClassName: "text-xs font-medium text-red-700" },
  { key: "status", header: "Trạng thái", render: (row) => row.status, cellClassName: "text-xs text-gray-700" },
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

// Tổng quan là trang chủ của từng role: mục nào là null trong view thì
// ẩn hẳn, chỉ hiện mục phục vụ công việc của role đó.
export default function OverviewClient({ view }: { view: OverviewView }) {
  const [slaPage, setSlaPage] = useState(1);
  const [lowTrustPage, setLowTrustPage] = useState(1);

  const slaList = view.slaRows ?? [];
  const slaTotalPages = Math.max(1, Math.ceil(slaList.length / SLA_PAGE_SIZE));
  const slaSafePage = Math.min(slaPage, slaTotalPages);
  const slaRows = slaList.slice((slaSafePage - 1) * SLA_PAGE_SIZE, slaSafePage * SLA_PAGE_SIZE);

  const lowTrustList = view.lowTrustRows ?? [];
  const lowTrustTotalPages = Math.max(1, Math.ceil(lowTrustList.length / LOW_TRUST_PAGE_SIZE));
  const lowTrustSafePage = Math.min(lowTrustPage, lowTrustTotalPages);
  const lowTrustRows = lowTrustList.slice(
    (lowTrustSafePage - 1) * LOW_TRUST_PAGE_SIZE,
    lowTrustSafePage * LOW_TRUST_PAGE_SIZE,
  );

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold text-slate-900">Tổng quan điều hành</h1>

      {view.loadWarnings.length > 0 && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Không tải được: {view.loadWarnings.join("; ")}. Thử tải lại trang.
        </p>
      )}

      {(() => {
        // Hướng C (Shopify): mở trang là thấy việc cần làm trước, bấm vào
        // tới đúng màn xử lý. Chỉ hiện việc còn tồn, đúng vai đang đăng nhập.
        const tasks: { count: number; title: string; detail: string; href: string; tone: "red" | "amber" | "dark" }[] = [];
        if (slaList.length > 0) {
          tasks.push({ count: slaList.length, title: "Đơn quá SLA / có nguy cơ trễ", detail: "Giao muộn hoặc sắp trễ mốc hẹn", href: "/orders", tone: "red" });
        }
        if (lowTrustList.length > 0) {
          tasks.push({ count: lowTrustList.length, title: "Địa chỉ tin cậy thấp", detail: "Chờ xác nhận hoặc sửa tay", href: "/address-split", tone: "red" });
        }
        if (view.approvalRows !== null && view.pendingTotal > 0) {
          tasks.push({ count: view.pendingTotal, title: "Đề xuất chờ duyệt", detail: "Con người quyết, hệ thống không tự quyết", href: "/workspace/approvals", tone: "amber" });
        }
        if (view.lowStock !== null && view.lowStock.total > 0) {
          tasks.push({ count: view.lowStock.total, title: "Mặt hàng sắp hết", detail: "Tồn kho dưới 7 ngày bán", href: "/warehouse", tone: "amber" });
        }
        if (view.myWork !== null && view.myWork.waiting > 0) {
          tasks.push({ count: view.myWork.waiting, title: "Việc của tôi đang chờ", detail: "Đơn được giao cho bạn, chưa đóng gói", href: "/warehouse/my-work", tone: "dark" });
        }
        if (view.myCalls !== null && view.myCalls.waiting > 0) {
          tasks.push({ count: view.myCalls.waiting, title: "Cuộc gọi chờ xử lý", detail: "Cuộc gọi telesale được giao cho bạn", href: "/customer-care", tone: "dark" });
        }
        if (view.myTickets !== null && view.myTickets.fresh + view.myTickets.inProgress + view.myTickets.waitingCustomer > 0) {
          tasks.push({ count: view.myTickets.fresh + view.myTickets.inProgress + view.myTickets.waitingCustomer, title: "Ticket đang mở", detail: "Mới, đang xử lý hoặc chờ khách", href: "/customer-care", tone: "dark" });
        }
        if (view.pendingReturns !== null && view.pendingReturns > 0) {
          tasks.push({ count: view.pendingReturns, title: "Đơn hoàn hàng chờ xử lý", detail: "Khách trả hàng, chưa xử lý xong", href: "/customer-care", tone: "dark" });
        }
        if (tasks.length === 0) {
          return null;
        }
        return (
          <section aria-label="Cần xử lý ngay" className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold text-gray-900">Cần xử lý ngay</h2>
            <div
              className={`grid grid-cols-1 gap-3 ${
                tasks.length > 1 ? "sm:grid-cols-2" : ""
              }`}
            >
              {tasks.map((task) => (
                <Link
                  key={task.title}
                  href={task.href}
                  className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300 hover:bg-slate-50/50"
                >
                  <span
                    className={`flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full px-2 text-[13px] font-bold text-white tabular-nums ${
                      task.tone === "red" ? "bg-destructive" : task.tone === "amber" ? "bg-amber-600" : "bg-primary"
                    }`}
                  >
                    {task.count}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-900">{task.title}</span>
                    <span className="block text-[13px] text-slate-500">{task.detail}</span>
                  </span>
                  <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-slate-400" />
                </Link>
              ))}
            </div>
          </section>
        );
      })()}

      {view.kpis !== null && view.kpis.length > 0 && (
        <section aria-label="Chỉ số hôm nay" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {view.kpis.map((kpi, index) => {
            const isOddMobileTail =
              view.kpis !== null &&
              view.kpis.length % 2 === 1 &&
              index === view.kpis.length - 1;
            return (
              <div
                key={kpi.label}
                className={`flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:p-5 ${
                  isOddMobileTail ? "col-span-2 sm:col-span-1" : ""
                }`}
              >
                <p className="text-sm font-medium text-slate-600">{kpi.label}</p>
                <p className="text-xl font-bold text-slate-900 tabular-nums">{kpi.value}</p>
              </div>
            );
          })}
        </section>
      )}

      {view.flowStates !== null && (
        <section aria-label="Luồng đơn hàng" className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-900">Luồng đơn hàng - 9 trạng thái</h2>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 xl:grid-cols-9">
            {view.flowStates.map((state) => (
              <div
                key={state.label}
                className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-2 py-3 text-center ${
                  state.highlight ? "border-red-200 bg-red-50" : "border-slate-200 bg-slate-50"
                }`}
              >
                <p className={`text-xl font-semibold tabular-nums ${state.highlight ? "text-red-700" : "text-slate-900"}`}>{state.count}</p>
                <p className="text-[11px] leading-tight text-slate-700">{state.label}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {(view.approvalRows !== null || view.guardrailRows !== null) && (
        <div className="flex flex-col gap-3 xl:flex-row">
          {view.approvalRows !== null && (
            <section aria-label="Hàng đợi duyệt" className="flex min-w-0 flex-col gap-3 rounded-lg border border-gray-200 bg-white p-4 xl:w-[58.6%]">
              <h2 className="text-sm font-semibold text-gray-900">Chờ duyệt ({view.pendingTotal}) - con người quyết, hệ thống không tự quyết</h2>
              {view.approvalRows.map((item) => (
                <div key={item.label} className="flex items-center gap-2">
                  <p className="min-w-0 flex-1 text-[13px] text-gray-700">{item.label}</p>
                  <p className="text-sm font-semibold text-gray-900 tabular-nums">{item.count}</p>
                  <Link href="/workspace/approvals" className="whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-primary">
                    Xem hàng đợi
                  </Link>
                </div>
              ))}
            </section>
          )}

          {view.guardrailRows !== null && (
            <section aria-label="Rào chắn backend" className="flex min-w-0 flex-1 flex-col gap-3 rounded-lg border border-gray-200 bg-white p-4">
              <h2 className="text-sm font-semibold text-gray-900">Rào chắn backend hôm nay ({view.guardrailTotal})</h2>
              {view.guardrailRows.map((item) => (
                <div key={item.label} className="flex items-center gap-2">
                  <p className="min-w-0 flex-1 text-[13px] text-gray-700">{item.label}</p>
                  <p className={`text-sm font-semibold tabular-nums ${item.count > 0 ? "text-red-700" : "text-slate-400"}`}>{item.count}</p>
                </div>
              ))}
            </section>
          )}
        </div>
      )}

      {view.dxSummary !== null && (
        <section aria-label="DX-Score" className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-gray-900">DX-Score (đo từ log) - {view.dxSummary.total}/100</h2>
            <Link href="/workspace/analytics" className="whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-primary">
              Xem BI và DX-Score
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {([
              ["P - Quy trình", view.dxSummary.p],
              ["D - Dữ liệu", view.dxSummary.d],
              ["I - Trí tuệ", view.dxSummary.i],
              ["H - Con người", view.dxSummary.h],
            ] as const).map(([label, score]) => (
              <div key={label} className="flex min-w-0 flex-col items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-3 text-center">
                <p className="text-xl font-bold text-slate-900 tabular-nums">{score}</p>
                <p className="text-[11px] text-slate-600">{label}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {view.biWarnings !== null && (
        <section aria-label="Cảnh báo BI chưa xử lý" className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Cảnh báo BI chưa xử lý ({view.biWarnings.length})</h2>
            <Link href="/workspace/analytics" className="whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-primary">
              Xem màn BI
            </Link>
          </div>
          {view.biWarnings.length === 0 ? (
            <p className="text-sm text-slate-600">Không có cảnh báo BI chưa xử lý.</p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
              {view.biWarnings.map((warning: BiWarningRow) => {
                const isStock = warning.title.toLowerCase().includes("tồn kho");
                const isReturn = warning.title.toLowerCase().includes("hoàn");
                const badgeClass = isReturn
                  ? "bg-red-50 text-red-700"
                  : isStock
                    ? "bg-amber-50 text-amber-800"
                    : "bg-sky-50 text-sky-700";
                const badgeLabel = isReturn
                  ? "Hoàn hàng"
                  : isStock
                    ? "Tồn kho"
                    : "Nhu cầu";
                return (
                  <div key={warning.key} className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                    <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${badgeClass}`}>
                      {badgeLabel}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-medium text-slate-900">{warning.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{warning.detail}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {view.slaRows !== null && (
        <section aria-label="Đơn quá SLA" className="overflow-hidden rounded-lg border border-gray-200 bg-white">
          <h2 className="flex h-11 items-center border-b border-gray-200 px-4 text-sm font-semibold text-gray-900">
            Đơn quá SLA / có nguy cơ trễ ({slaList.length})
          </h2>
          <Table bare columns={SLA_COLUMNS} rows={slaRows} rowKey={(row) => row.id} emptyText="Không có đơn quá SLA / có nguy cơ trễ." />
          <div className="border-t border-gray-200">
            <Pagination
              page={slaSafePage}
              totalPages={slaTotalPages}
              onPageChange={setSlaPage}
              range={{
                end: Math.min(slaSafePage * SLA_PAGE_SIZE, slaList.length),
                start: slaList.length === 0 ? 0 : (slaSafePage - 1) * SLA_PAGE_SIZE + 1,
                total: slaList.length,
              }}
            />
          </div>
        </section>
      )}

      {view.lowTrustRows !== null && (
        <section aria-label="Địa chỉ tin cậy thấp" className="overflow-hidden rounded-lg border border-gray-200 bg-white">
          <div className="flex h-11 items-center justify-between border-b border-gray-200 px-4">
            <h2 className="text-sm font-semibold text-gray-900">
              Địa chỉ tin cậy thấp chờ xác nhận ({lowTrustList.length})
            </h2>
            <Link href="/address-split" className="whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-primary">
              Xem phân tách địa chỉ
            </Link>
          </div>
          <Table bare columns={LOW_TRUST_COLUMNS} rows={lowTrustRows} rowKey={(row) => row.id} emptyText="Không có đơn địa chỉ tin cậy thấp." />
          <div className="border-t border-gray-200">
            <Pagination
              page={lowTrustSafePage}
              totalPages={lowTrustTotalPages}
              onPageChange={setLowTrustPage}
              range={{
                end: Math.min(lowTrustSafePage * LOW_TRUST_PAGE_SIZE, lowTrustList.length),
                start: lowTrustList.length === 0 ? 0 : (lowTrustSafePage - 1) * LOW_TRUST_PAGE_SIZE + 1,
                total: lowTrustList.length,
              }}
            />
          </div>
        </section>
      )}

      {view.fleetVehicles !== null && view.fleetDrivers !== null && (
        <div className="flex flex-col gap-3 xl:flex-row">
          <section aria-label="Xe sẵn sàng" className="flex min-w-0 flex-1 flex-col gap-3 rounded-lg border border-gray-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-gray-900">Xe sẵn sàng ({view.fleetVehicles.length})</h2>
            {view.fleetVehicles.length === 0 ? (
              <p className="text-sm text-gray-700">Không có xe sẵn sàng.</p>
            ) : (
              view.fleetVehicles.map((vehicle: FleetVehicleRow) => (
                <div key={vehicle.id} className="flex items-center gap-2">
                  <p className="min-w-0 flex-1 text-[13px] font-medium text-gray-900">{vehicle.plate}</p>
                  <p className="text-xs text-gray-700">{vehicle.type}</p>
                </div>
              ))
            )}
          </section>

          <section aria-label="Tài xế sẵn sàng" className="flex min-w-0 flex-1 flex-col gap-3 rounded-lg border border-gray-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-gray-900">Tài xế sẵn sàng ({view.fleetDrivers.length})</h2>
            {view.fleetDrivers.length === 0 ? (
              <p className="text-sm text-gray-700">Không có tài xế sẵn sàng.</p>
            ) : (
              view.fleetDrivers.map((driver: FleetDriverRow) => (
                <div key={driver.id} className="flex items-center gap-2">
                  <p className="min-w-0 flex-1 text-[13px] font-medium text-gray-900">{driver.name}</p>
                  <p className="text-xs text-gray-700">{driver.phone}</p>
                </div>
              ))
            )}
          </section>
        </div>
      )}

      {view.myWork !== null && (
        <section aria-label="Việc của tôi" className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-gray-900">Việc của tôi - đang chờ ({view.myWork.waiting}), đang đóng gói ({view.myWork.packing})</h2>
            <Link href="/warehouse/my-work" className="whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-primary">
              Xem hàng đợi kho
            </Link>
          </div>
          <Table bare columns={MY_WORK_COLUMNS} rows={view.myWork.rows} rowKey={(row) => row.orderId} emptyText="Không có đơn nào được giao cho bạn." />
        </section>
      )}

      {view.lowStock !== null && (
        <section aria-label="Mặt hàng sắp hết" className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-gray-900">Mặt hàng sắp hết ({view.lowStock.total})</h2>
            <Link href="/warehouse" className="whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-primary">
              Xem tồn kho
            </Link>
          </div>
          <Table bare columns={LOW_STOCK_COLUMNS} rows={view.lowStock.rows} rowKey={(row) => row.sku} emptyText="Không có mặt hàng sắp hết." />
          {view.lowStock.total > view.lowStock.rows.length && (
            <p className="text-xs text-gray-700">
              Hiện 5 mặt hàng tồn thấp nhất, còn {view.lowStock.total - view.lowStock.rows.length} mặt hàng sắp hết nữa.
            </p>
          )}
        </section>
      )}

      {view.myCalls !== null && (
        <section aria-label="Cuộc gọi của tôi" className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-gray-900">Cuộc gọi của tôi - chờ xử lý ({view.myCalls.waiting}), đang xử lý ({view.myCalls.inProgress})</h2>
            <Link href="/customer-care" className="whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-primary">
              Xem chăm sóc khách hàng
            </Link>
          </div>
          <Table bare columns={MY_CALL_COLUMNS} rows={view.myCalls.rows} rowKey={(row) => row.orderId} emptyText="Không có cuộc gọi nào được giao cho bạn." />
        </section>
      )}

      {view.myTickets !== null && (
        <section aria-label="Ticket đang mở" className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-gray-900">
              Ticket đang mở - mới ({view.myTickets.fresh}), đang xử lý ({view.myTickets.inProgress}), chờ khách ({view.myTickets.waitingCustomer})
            </h2>
            <Link href="/customer-care" className="whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-primary">
              Xem chăm sóc khách hàng
            </Link>
          </div>
          <Table bare columns={TICKET_COLUMNS} rows={view.myTickets.rows} rowKey={(row) => row.id} emptyText="Không có ticket đang mở." />
        </section>
      )}

      {view.pendingReturns !== null && (
        <section aria-label="Hoàn hàng chờ xử lý" className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-gray-900">Đơn hoàn hàng chờ xử lý ({view.pendingReturns})</h2>
            <Link href="/customer-care" className="whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-primary">
              Xem chăm sóc khách hàng
            </Link>
          </div>
          {view.pendingReturns === 0 && (
            <p className="text-sm text-gray-700">Không có đơn hoàn hàng chờ xử lý.</p>
          )}
        </section>
      )}
    </div>
  );
}
