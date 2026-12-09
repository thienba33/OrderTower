// SPDX-License-Identifier: Apache-2.0
"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Search } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { Table, type TableColumn } from "@/components/ui/Table";
import { APPROVAL_TICKET_TYPES, TICKET_STATUS_PILL } from "@/data/cskh";
import { displayActor } from "@/lib/display-actor";
import {
  ticketApplyLabel,
  ticketApplyTarget,
  type ApiTicket,
} from "./ticket-queue-types";

const PAGE_SIZE = 6;

type Tab = "Tất cả" | "Chờ duyệt" | "Đã duyệt" | "Từ chối" | "Đã đóng";

const TAB_STATUS: Record<Exclude<Tab, "Tất cả">, ApiTicket["status"]> = {
  "Chờ duyệt": "Chờ duyệt",
  "Đã duyệt": "Đã duyệt",
  "Từ chối": "Từ chối",
  "Đã đóng": "Đã đóng",
};

// Giờ VN dạng DD/MM HH:mm, ví dụ 16/11 12:19.
function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("day")}/${get("month")} ${get("hour")}:${get("minute")}`;
}

export default function TicketQueueClient({
  tickets,
  username,
  roles,
}: {
  tickets: ApiTicket[];
  username: string;
  roles: string[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("Tất cả");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [page, setPage] = useState(1);
  const [dialogTarget, setDialogTarget] = useState<ApiTicket | null>(null);
  const [dialogMode, setDialogMode] = useState<"approve" | "reject">("approve");
  const [reason, setReason] = useState("");
  const [dialogError, setDialogError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [applyTarget, setApplyTarget] = useState<ApiTicket | null>(null);
  const [applyError, setApplyError] = useState("");
  const [applying, setApplying] = useState(false);
  const [notice, setNotice] = useState("");

  // Chỉ ticket hủy/hoàn mới vào hàng chờ duyệt; ticket luồng cũ không
  // hiện ở màn này.
  const queueTickets = useMemo(
    () =>
      tickets.filter((ticket) =>
        (APPROVAL_TICKET_TYPES as readonly string[]).includes(ticket.type),
      ),
    [tickets],
  );

  // Chỉ Quản lý hoặc Quản trị viên mới được quyết định, và không được
  // duyệt ticket do chính mình tạo. Đây chỉ là tiện ích giao diện;
  // API kiểm tra lại vai trò và người tạo ở server.
  const canDecide = roles.includes("Quản lý") || roles.includes("Quản trị viên");
  const isDecidable = (ticket: ApiTicket) =>
    canDecide && ticket.status === "Chờ duyệt" && ticket.createdBy !== username;
  // Áp ticket đã duyệt lên đơn: Quản lý/Quản trị viên nào cũng áp được,
  // không bắt buộc trùng người đã duyệt; API ghi rõ ai áp, ai duyệt.
  const canApply = (ticket: ApiTicket) =>
    canDecide && ticket.status === "Đã duyệt";

  const counts = useMemo(() => {
    const byStatus: Record<ApiTicket["status"], number> = {
      "Mới": 0,
      "Đang xử lý": 0,
      "Chờ khách": 0,
      "Đã đóng": 0,
      "Chờ duyệt": 0,
      "Đã duyệt": 0,
      "Từ chối": 0,
    };
    for (const ticket of queueTickets) {
      byStatus[ticket.status] += 1;
    }
    return byStatus;
  }, [queueTickets]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return queueTickets.filter((ticket) => {
      if (tab !== "Tất cả" && ticket.status !== TAB_STATUS[tab]) return false;
      if (typeFilter !== "" && ticket.type !== typeFilter) return false;
      if (
        query !== "" &&
        !`${ticket.id} ${ticket.orderId} ${ticket.customer} ${ticket.content}`.toLowerCase().includes(query)
      ) {
        return false;
      }
      return true;
    });
  }, [queueTickets, tab, search, typeFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const range =
    filtered.length === 0
      ? { start: 0, end: 0, total: 0 }
      : {
          start: (safePage - 1) * PAGE_SIZE + 1,
          end: Math.min(safePage * PAGE_SIZE, filtered.length),
          total: filtered.length,
        };

  const resetFilters = () => {
    setSearch("");
    setTypeFilter("");
    setTab("Tất cả");
    setPage(1);
    setNotice("");
  };

  const openDialog = (ticket: ApiTicket, mode: "approve" | "reject") => {
    if (!isDecidable(ticket)) {
      return;
    }
    setDialogTarget(ticket);
    setDialogMode(mode);
    setReason("");
    setDialogError("");
    setNotice("");
  };

  const confirmDecision = async (decision: "approve" | "reject") => {
    if (dialogTarget === null || submitting) {
      return;
    }
    if (decision === "reject" && reason.trim() === "") {
      return;
    }
    setSubmitting(true);
    setDialogError("");
    const body =
      decision === "approve" && reason.trim() === ""
        ? {}
        : { reason: reason.trim() };
    let response: Response;
    try {
      response = await fetch(`/api/tickets/${encodeURIComponent(dialogTarget.id)}/${decision}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch {
      setDialogError("Không gọi được API.");
      setSubmitting(false);
      return;
    }
    if (!response.ok) {
      let message = "Không thực hiện được, vui lòng thử lại sau.";
      try {
        const data: unknown = await response.json();
        const text = (data as Record<string, unknown> | null)?.message;
        if (typeof text === "string" && text.length > 0) {
          message = text;
        }
      } catch {
        // Giữ message mặc định ở trên.
      }
      setDialogError(message);
      setSubmitting(false);
      return;
    }
    const targetId = dialogTarget.id;
    setPage(1);
    setDialogTarget(null);
    setSubmitting(false);
    setNotice(
      `Đã ${decision === "approve" ? "duyệt" : "từ chối"} ticket ${targetId}.`,
    );
    router.refresh();
  };

  // Áp ticket đã duyệt lên đơn rồi đóng ticket. Áp thất bại (đơn đã
  // đóng trước, hoàn mà đơn chưa giao) thì API báo lỗi rõ và ticket
  // vẫn mở ở "Đã duyệt" để xử lý tay, không tự đóng.
  const confirmApply = async () => {
    if (applyTarget === null || applying) {
      return;
    }
    setApplying(true);
    setApplyError("");
    let response: Response;
    try {
      response = await fetch(`/api/tickets/${encodeURIComponent(applyTarget.id)}/apply`, {
        method: "POST",
      });
    } catch {
      setApplyError("Không gọi được API.");
      setApplying(false);
      return;
    }
    if (!response.ok) {
      let message = "Không thực hiện được, vui lòng thử lại sau.";
      try {
        const data: unknown = await response.json();
        const text = (data as Record<string, unknown> | null)?.message;
        if (typeof text === "string" && text.length > 0) {
          message = text;
        }
      } catch {
        // Giữ message mặc định ở trên.
      }
      setApplyError(message);
      setApplying(false);
      return;
    }
    const target = applyTarget;
    setApplyTarget(null);
    setApplying(false);
    setNotice(
      `Đã áp ticket ${target.id}: đơn ${target.orderId} sang ${ticketApplyTarget(target)}, ticket đã đóng.`,
    );
    router.refresh();
  };

  const columns: TableColumn<ApiTicket>[] = [
    {
      key: "id",
      header: "Mã YC",
      render: (row) => <span className="font-medium text-gray-900">{row.id}</span>,
      cellClassName: "text-xs",
      headerClassName: "w-[90px]",
    },
    {
      key: "customer",
      header: "Khách hàng",
      render: (row) => row.customer,
      cellClassName: "text-xs text-gray-700",
      headerClassName: "w-[100px]",
    },
    {
      key: "orderId",
      header: "Mã đơn",
      render: (row) => row.orderId,
      cellClassName: "text-xs font-medium text-gray-900",
      headerClassName: "w-[100px]",
    },
    {
      key: "type",
      header: "Loại",
      render: (row) => (
        <span
          className={`inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-2.5 text-xs font-medium ${
            row.type === "Hủy đơn" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"
          }`}
        >
          {row.type}
        </span>
      ),
      headerClassName: "w-[110px]",
    },
    {
      key: "content",
      header: "Lý do",
      render: (row) => row.content,
      cellClassName: "text-xs text-gray-700 !whitespace-normal",
      headerClassName: "w-[260px]",
    },
    {
      key: "creator",
      header: "Người tạo",
      render: (row) => displayActor(row.createdBy),
      cellClassName: "text-xs text-gray-700",
      headerClassName: "w-[150px]",
    },
    {
      key: "decider",
      header: "Người quyết định",
      render: (row) =>
        row.decidedBy === null ? (
          <span className="text-gray-400">-</span>
        ) : (
          <span className="flex flex-col">
            <span>{row.decidedBy}</span>
            {row.decisionReason !== null && row.decisionReason !== "" && (
              <span className="text-gray-500">{row.decisionReason}</span>
            )}
          </span>
        ),
      cellClassName: "text-xs text-gray-700 !whitespace-normal",
      headerClassName: "w-[150px]",
    },
    {
      key: "status",
      header: "Trạng thái",
      render: (row) => (
        <span
          className={`inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-2.5 text-xs font-medium ${TICKET_STATUS_PILL[row.status]}`}
        >
          {row.status}
        </span>
      ),
      headerClassName: "w-[110px]",
    },
    {
      key: "updated",
      header: "Cập nhật",
      render: (row) => formatDateTime(row.updatedAt),
      cellClassName: "text-xs text-gray-700",
      headerClassName: "w-[110px]",
    },
    {
      key: "actions",
      header: "Hành động",
      render: (row) => {
        if (isDecidable(row)) {
          return (
            <span className="flex items-center gap-2 text-xs font-medium">
              <button
                type="button"
                onClick={() => openDialog(row, "approve")}
                className="text-red-700 underline"
              >
                Duyệt
              </button>
              <button
                type="button"
                onClick={() => openDialog(row, "reject")}
                className="text-gray-500 underline"
              >
                Từ chối
              </button>
            </span>
          );
        }
        if (canApply(row)) {
          return (
            <button
              type="button"
              onClick={() => {
                setApplyTarget(row);
                setApplyError("");
                setNotice("");
              }}
              className="text-xs font-medium text-red-700 underline"
            >
              {ticketApplyLabel(row)}
            </button>
          );
        }
        if (row.status === "Chờ duyệt" && row.createdBy === username) {
          return <span className="text-xs text-gray-400">Ticket của bạn</span>;
        }
        if (row.status === "Đã đóng") {
          return <span className="text-xs text-gray-500">Đã áp xong</span>;
        }
        if (row.status === "Từ chối") {
          return <span className="text-xs text-gray-500">Đã từ chối</span>;
        }
        return <span className="text-xs text-gray-400">-</span>;
      },
      headerClassName: "w-[130px]",
    },
  ];

  const kpis: { label: string; value: number }[] = [
    { label: "Chờ duyệt", value: counts["Chờ duyệt"] },
    { label: "Đã duyệt", value: counts["Đã duyệt"] },
    { label: "Đã từ chối", value: counts["Từ chối"] },
    { label: "Đã đóng (áp xong)", value: counts["Đã đóng"] },
  ];

  const tabs: { label: Tab; count: number }[] = [
    { label: "Tất cả", count: queueTickets.length },
    { label: "Chờ duyệt", count: counts["Chờ duyệt"] },
    { label: "Đã duyệt", count: counts["Đã duyệt"] },
    { label: "Từ chối", count: counts["Từ chối"] },
    { label: "Đã đóng", count: counts["Đã đóng"] },
  ];

  const dialogTitle =
    dialogTarget === null
      ? ""
      : `${dialogTarget.id} - ${dialogTarget.type} đơn ${dialogTarget.orderId}`;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold text-slate-900">Hàng chờ duyệt ticket</h1>
      <p className="text-sm text-gray-600">
        Chỉ Quản lý hoặc Quản trị viên duyệt và áp ticket.
      </p>

      {notice !== "" && (
        <p className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
          {notice}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="rounded-lg border border-gray-200 bg-white p-5">
            <p className="text-sm font-medium text-gray-500">{kpi.label}</p>
            <p className="mt-3 text-xl font-bold text-slate-900">{kpi.value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
        {tabs.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => {
              setTab(item.label);
              setPage(1);
            }}
            className={`h-9 flex-1 whitespace-nowrap rounded-md px-4 text-sm tabular-nums transition-colors ${
              tab === item.label
                ? "bg-white font-semibold text-primary shadow-sm"
                : "bg-transparent font-medium text-slate-600 hover:text-slate-900"
            }`}
          >
            {item.label} ({item.count})
          </button>
        ))}
      </div>

      <div className="rounded-lg border border-gray-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-[340px] max-w-full">
            <Search size={18} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Tìm mã ticket, mã đơn, khách hàng, lý do..."
              aria-label="Tìm trong hàng chờ duyệt ticket"
              className="h-10 w-full rounded-md border border-gray-300 bg-white pl-9 pr-3 text-sm text-gray-700 outline-none placeholder:text-gray-500 focus:border-gray-500"
            />
          </div>
          <div className="relative w-[200px] max-w-full">
            <select
              value={typeFilter}
              onChange={(event) => {
                setTypeFilter(event.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo loại ticket"
              className="h-10 w-full appearance-none rounded-md border border-gray-300 bg-white pl-3 pr-8 text-sm text-gray-700 outline-none focus:border-gray-500"
            >
              <option value="">Tất cả loại</option>
              {APPROVAL_TICKET_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
            <ChevronDown size={16} aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="flex h-9 items-center rounded-md px-3 text-sm font-medium text-gray-700 hover:bg-gray-100"
          >
            Xóa bộ lọc
          </button>
        </div>
      </div>

      <section aria-label="Danh sách ticket chờ duyệt" className="overflow-hidden rounded-lg border border-gray-200 bg-white">
        <h2 className="flex h-11 items-center border-b border-gray-200 px-4 text-sm font-semibold text-gray-900">
          Danh sách ticket hủy / hoàn
        </h2>
        <Table bare columns={columns} rows={paged} rowKey={(row) => row.id} emptyText="Không có ticket nào." />
        <div className="border-t border-gray-200">
          <Pagination page={safePage} totalPages={totalPages} onPageChange={setPage} range={range} />
        </div>
      </section>

      <Modal
        open={dialogTarget !== null}
        onClose={() => setDialogTarget(null)}
        title="Xác nhận duyệt"
        footer={
          <>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setDialogTarget(null)}
              className="flex h-9 items-center rounded-md border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Quay lại
            </button>
            <button
              type="button"
              disabled={submitting || reason.trim() === ""}
              onClick={() => confirmDecision("reject")}
              className="flex h-9 items-center rounded-md border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitting ? "Đang xử lý..." : "Từ chối"}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => confirmDecision("approve")}
              className="flex h-9 items-center rounded-md bg-primary px-3 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitting ? "Đang xử lý..." : "Xác nhận duyệt"}
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="text-xs text-gray-500">{dialogTitle}</p>
          <div className="rounded-lg border border-gray-300 p-3 text-sm text-gray-700">
            {dialogTarget?.content}
          </div>
          {dialogError !== "" && (
            <p className="text-sm text-red-700">{dialogError}</p>
          )}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ticket-decision-reason" className="text-sm font-medium text-gray-700">
              {dialogMode === "approve" ? "Lý do duyệt (không bắt buộc)" : "Lý do từ chối (bắt buộc)"}
            </label>
            <textarea
              id="ticket-decision-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Khách đã xác nhận qua điện thoại..."
              rows={3}
              className="h-[72px] w-full resize-none rounded-md border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none placeholder:text-gray-400 focus:border-gray-500"
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={applyTarget !== null}
        onClose={() => setApplyTarget(null)}
        title="Áp ticket lên đơn"
        footer={
          <>
            <button
              type="button"
              disabled={applying}
              onClick={() => setApplyTarget(null)}
              className="flex h-9 items-center rounded-md border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Quay lại
            </button>
            <button
              type="button"
              disabled={applying}
              onClick={confirmApply}
              className="flex h-9 items-center rounded-md bg-primary px-3 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {applying ? "Đang áp..." : "Áp lên đơn"}
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-gray-700">
            {applyTarget !== null && (
              <>
                Áp đơn <span className="font-medium">{applyTarget.orderId}</span> sang{" "}
                <span className="font-medium">{ticketApplyTarget(applyTarget)}</span> theo ticket{" "}
                <span className="font-medium">{applyTarget.id}</span> đã duyệt, rồi đóng ticket.
              </>
            )}
          </p>
          <p className="text-sm text-gray-500">
            {applyTarget !== null && applyTarget.type === "Hủy đơn"
              ? "Hủy được từ mọi trạng thái chưa đóng; đơn giao đang chạy sẽ bị hủy theo. Đơn đã hủy không khôi phục được."
              : "Hoàn hàng chỉ áp được cho đơn đã giao."}
          </p>
          {applyError !== "" && (
            <p className="text-sm text-red-700">{applyError}</p>
          )}
        </div>
      </Modal>
    </div>
  );
}
