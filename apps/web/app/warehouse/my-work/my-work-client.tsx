"use client";

// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Pagination } from "@/components/ui/Pagination";
import { Table, type TableColumn } from "@/components/ui/Table";
import { formatMoney } from "@/data/orders";
import type { PackingQueueError } from "../warehouse-types";
import type {
  ApiAssignment,
  AssignmentStatus,
} from "../../customer-care/customer-care-types";
import type { ApiWaveRequest } from "../../distribution/distribution-types";
import type { ApiOrder } from "../../orders/orders-types";

const QUEUE_PAGE_SIZE = 5;

const ACTIVE_QUEUE_STATUSES: AssignmentStatus[] = ["Chờ xử lý", "Đang xử lý"];

const QUEUE_STATUS_PILL: Record<AssignmentStatus, string> = {
  "Chờ xử lý": "bg-amber-50 text-amber-800",
  "Đang xử lý": "bg-green-50 text-green-700",
  "Hoàn thành": "bg-blue-50 text-blue-700",
  "Đã hủy": "bg-gray-50 text-gray-700",
};

interface PackingQueueRow {
  assignment: ApiAssignment;
  order: ApiOrder | null;
}

interface MyWorkClientProps {
  myAssignments: ApiAssignment[];
  myOrders: ApiOrder[];
  queueError: PackingQueueError | null;
  username: string;
  pendingWaveRequest: ApiWaveRequest | null;
}

export default function MyWorkClient({
  myAssignments,
  myOrders,
  queueError,
  username,
  pendingWaveRequest,
}: MyWorkClientProps) {
  const router = useRouter();

  // Hàng đợi phân đơn của nhân viên kho đang đăng nhập: phân đơn kho
  // đang hoạt động, mới nhất lên trước. Đơn không tìm thấy (không bao
  // giờ bị xóa) thì vẫn hiện phân đơn với trạng thái đơn là "-".
  const myQueue = useMemo<PackingQueueRow[]>(() => {
    const orderById = new Map(myOrders.map((order) => [order.id, order]));
    return myAssignments
      .filter(
        (item) =>
          item.kind === "warehouse" &&
          item.assignedTo === username &&
          ACTIVE_QUEUE_STATUSES.includes(item.status),
      )
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))
      .map((assignment) => ({
        assignment,
        order: orderById.get(assignment.orderId) ?? null,
      }));
  }, [myAssignments, myOrders, username]);

  const [queuePage, setQueuePage] = useState(1);
  const [queueBusyId, setQueueBusyId] = useState<string | null>(null);
  const [queueErrorText, setQueueErrorText] = useState("");
  // Đang chạy thao tác lô nào (null là không chạy); trong lúc chạy thì
  // khóa cả nút từng dòng lẫn checkbox để lựa chọn không đổi giữa chừng.
  const [batchBusyAction, setBatchBusyAction] = useState<"start" | "complete" | null>(null);
  const [batchResultText, setBatchResultText] = useState("");
  const [batchResultOk, setBatchResultOk] = useState(true);
  const anyBusy = queueBusyId !== null || batchBusyAction !== null;

  // Tick chọn theo lô: giữ theo mã phân đơn, chọn được cả dòng ở trang
  // khác (chọn tất cả là chọn toàn bộ hàng đợi, không chỉ trang hiện
  // tại). Mở tab in hay tải lại dữ liệu cũng không mất lựa chọn.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const selectedRows = useMemo(
    () => myQueue.filter((row) => selectedIds.has(row.assignment.id)),
    [myQueue, selectedIds],
  );
  const allSelected =
    myQueue.length > 0 && myQueue.every((row) => selectedIds.has(row.assignment.id));
  const someSelected = selectedRows.length > 0 && !allSelected;
  const toggleSelected = (assignmentId: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(assignmentId)) {
        next.delete(assignmentId);
      } else {
        next.add(assignmentId);
      }
      return next;
    });
  };
  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(myQueue.map((row) => row.assignment.id)));
    }
  };
  // Mã đơn đã tick, giữ đúng thứ tự hàng đợi, để mở trang in gộp.
  const selectedOrderIds = selectedRows.map((row) => row.assignment.orderId);

  // Yêu cầu nhận đợt mới: chỉ hiện khi không còn phân đơn nào đang hoạt
  // động (đã đóng xong đợt). Đã gửi yêu cầu đang chờ thì hiện trạng thái
  // chờ, không gửi thêm được.
  const [waveRequestBusy, setWaveRequestBusy] = useState(false);
  const [waveRequestErrorText, setWaveRequestErrorText] = useState("");
  const submitWaveRequest = async () => {
    setWaveRequestBusy(true);
    setWaveRequestErrorText("");
    try {
      const response = await fetch(
        "/api/ai-assignments/warehouse/wave-requests",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({}),
        },
      );
      if (!response.ok) {
        const data: unknown = await response.json().catch(() => null);
        const message = (data as { message?: unknown } | null)?.message;
        setWaveRequestErrorText(
          typeof message === "string" && message !== ""
            ? message
            : `Gửi yêu cầu lỗi (${response.status}).`,
        );
        return;
      }
      router.refresh();
    } catch {
      setWaveRequestErrorText("Không gọi được máy chủ, thử lại sau.");
    } finally {
      setWaveRequestBusy(false);
    }
  };

  const queueTotalPages = Math.max(
    1,
    Math.ceil(myQueue.length / QUEUE_PAGE_SIZE),
  );
  const queueSafePage = Math.min(queuePage, queueTotalPages);
  const queuePaged = myQueue.slice(
    (queueSafePage - 1) * QUEUE_PAGE_SIZE,
    queueSafePage * QUEUE_PAGE_SIZE,
  );
  const queueRange =
    myQueue.length === 0
      ? { start: 0, end: 0, total: 0 }
      : {
          start: (queueSafePage - 1) * QUEUE_PAGE_SIZE + 1,
          end: Math.min(queueSafePage * QUEUE_PAGE_SIZE, myQueue.length),
          total: myQueue.length,
        };

  // Bắt đầu hoặc hoàn thành phân đơn qua route nội bộ; lỗi hiện message
  // của API, xong thì tải lại dữ liệu server.
  const submitQueueAction = async (
    assignmentId: string,
    action: "start" | "complete",
  ) => {
    setQueueBusyId(`${action}-${assignmentId}`);
    setQueueErrorText("");
    try {
      const response = await fetch(`/api/assignments/${assignmentId}/${action}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!response.ok) {
        const data: unknown = await response.json().catch(() => null);
        const message = (data as { message?: unknown } | null)?.message;
        setQueueErrorText(
          typeof message === "string" && message !== ""
            ? message
            : `Thao tác lỗi (${response.status}).`,
        );
        return;
      }
      router.refresh();
    } catch {
      setQueueErrorText("Không gọi được máy chủ, thử lại sau.");
    } finally {
      setQueueBusyId(null);
    }
  };

  // Bắt đầu hoặc hoàn thành cả lô đã tick: gọi lặp endpoint từng phân
  // đơn hiện có, không thêm endpoint lô mới (mỗi lần gọi đã có sẵn rào
  // trạng thái, ghi audit và đồng bộ trạng thái đơn riêng). Chỉ gọi các
  // dòng đúng trạng thái (Bắt đầu chỉ dòng "Chờ xử lý", Hoàn thành chỉ
  // dòng "Đang xử lý"); dòng sai trạng thái thì bỏ qua và báo rõ. Đơn
  // nào lỗi thì ghi lại và gọi tiếp các đơn còn lại, không dừng cả lô.
  // Lựa chọn giữ nguyên sau khi chạy để nhân viên đóng xong lô thì bấm
  // Hoàn thành luôn không cần tick lại.
  const submitBatchAction = async (action: "start" | "complete") => {
    const expectedStatus: AssignmentStatus =
      action === "start" ? "Chờ xử lý" : "Đang xử lý";
    const targets = selectedRows.filter(
      (row) => row.assignment.status === expectedStatus,
    );
    const skipped = selectedRows.length - targets.length;
    const actionLabel = action === "start" ? "bắt đầu" : "hoàn thành";
    setBatchBusyAction(action);
    setBatchResultText("");
    const failed: string[] = [];
    let succeeded = 0;
    for (const row of targets) {
      try {
        const response = await fetch(`/api/assignments/${row.assignment.id}/${action}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({}),
        });
        if (!response.ok) {
          const data: unknown = await response.json().catch(() => null);
          const message = (data as { message?: unknown } | null)?.message;
          failed.push(
            `${row.assignment.orderId}: ${typeof message === "string" && message !== "" ? message : `lỗi (${response.status})`}`,
          );
        } else {
          succeeded += 1;
        }
      } catch {
        failed.push(`${row.assignment.orderId}: không gọi được máy chủ`);
      }
    }
    const parts: string[] = [];
    if (succeeded > 0) {
      parts.push(`Đã ${actionLabel} ${succeeded} đơn.`);
    }
    if (skipped > 0) {
      parts.push(
        `${skipped} đơn đã bỏ qua vì không ở trạng thái "${expectedStatus}".`,
      );
    }
    if (failed.length > 0) {
      parts.push(`${failed.length} đơn lỗi: ${failed.join("; ")}.`);
    }
    if (parts.length === 0) {
      parts.push(
        `Không có đơn nào ở trạng thái "${expectedStatus}" để ${actionLabel}.`,
      );
    }
    setBatchResultOk(failed.length === 0);
    setBatchResultText(parts.join(" "));
    setBatchBusyAction(null);
    router.refresh();
  };

  const queueColumns: TableColumn<PackingQueueRow>[] = [
    {
      key: "select",
      header: (
        <input
          type="checkbox"
          aria-label="Chọn tất cả đơn được phân công"
          checked={allSelected}
          disabled={anyBusy}
          ref={(element) => {
            if (element) {
              element.indeterminate = someSelected;
            }
          }}
          onChange={toggleSelectAll}
          className="h-4 w-4 align-middle accent-slate-900"
        />
      ),
      render: (row) => (
        <input
          type="checkbox"
          aria-label={`Chọn đơn ${row.assignment.orderId}`}
          checked={selectedIds.has(row.assignment.id)}
          disabled={anyBusy}
          onChange={() => toggleSelected(row.assignment.id)}
          className="h-4 w-4 align-middle accent-slate-900"
        />
      ),
      cellClassName: "w-[44px]",
    },
    {
      key: "id",
      header: "Mã đơn",
      render: (row) => (
        <span className="font-medium text-gray-900">{row.assignment.orderId}</span>
      ),
      cellClassName: "w-[109px]",
    },
    {
      key: "state",
      header: "Trạng thái đơn",
      render: (row) => row.order?.state ?? "-",
      cellClassName: "w-[149px]",
    },
    {
      key: "customer",
      header: "Khách hàng",
      render: (row) => row.order?.customer ?? "-",
      cellClassName: "w-[149px]",
    },
    {
      key: "items",
      header: "Sản phẩm",
      render: (row) => {
        if (row.order === null || row.order.items.length === 0) return "-";
        return row.order.items
          .map((item) => `${item.sku} x${item.quantity}`)
          .join(", ");
      },
      cellClassName: "w-[259px] !whitespace-normal",
    },
    {
      key: "total",
      header: "Tổng tiền",
      render: (row) => (row.order === null ? "-" : formatMoney(row.order.total)),
      align: "right",
      cellClassName: "w-[119px] tabular-nums",
    },
    {
      key: "status",
      header: "Trạng thái phân đơn",
      render: (row) => (
        <span
          className={`inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-2.5 text-xs font-medium ${QUEUE_STATUS_PILL[row.assignment.status]}`}
        >
          {row.assignment.status}
        </span>
      ),
      cellClassName: "w-[139px]",
    },
    {
      key: "actions",
      header: "Hành động",
      render: (row) => (
        <span className="flex flex-wrap items-center gap-2">
          {row.assignment.status === "Chờ xử lý" && (
            <button
              type="button"
              disabled={anyBusy}
              onClick={() => void submitQueueAction(row.assignment.id, "start")}
              className="flex h-8 items-center rounded-md bg-primary px-2.5 text-[13px] font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {queueBusyId === `start-${row.assignment.id}` ? "Đang bắt đầu..." : "Bắt đầu"}
            </button>
          )}
          {row.assignment.status === "Đang xử lý" && (
            <button
              type="button"
              disabled={anyBusy}
              onClick={() => void submitQueueAction(row.assignment.id, "complete")}
              className="flex h-8 items-center rounded-md bg-primary px-2.5 text-[13px] font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {queueBusyId === `complete-${row.assignment.id}` ? "Đang hoàn thành..." : "Hoàn thành"}
            </button>
          )}
          <Link
            href={`/orders/${row.assignment.orderId}`}
            className="text-xs font-medium text-red-700 underline"
          >
            Xem đơn
          </Link>
        </span>
      ),
      cellClassName: "w-[219px]",
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <h1 className="flex-1 text-xl font-bold text-slate-900">Việc của tôi</h1>
      </div>

      {myQueue.length === 0 && (
        <section aria-label="Yêu cầu nhận đợt mới" className="rounded-lg border border-gray-200 bg-white p-4">
          {pendingWaveRequest !== null ? (
            <p className="text-sm text-gray-700">
              Đã gửi yêu cầu nhận đợt mới, đang chờ Điều phối viên chia đợt.
            </p>
          ) : (
            <>
              <p className="mb-2 text-sm text-gray-700">
                Bạn đã đóng xong đợt. Gửi yêu cầu để Điều phối viên chia đợt mới cho bạn.
              </p>
              <button
                type="button"
                disabled={waveRequestBusy}
                onClick={() => void submitWaveRequest()}
                className="flex h-9 items-center rounded-md bg-primary px-3 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {waveRequestBusy ? "Đang gửi..." : "Yêu cầu nhận đợt mới"}
              </button>
            </>
          )}
          {waveRequestErrorText !== "" && (
            <p className="mt-2 text-sm text-red-700">{waveRequestErrorText}</p>
          )}
        </section>
      )}

      <section aria-label="Đơn được phân công" className="overflow-hidden rounded-lg border border-gray-200 bg-white">
        <div className="flex h-11 items-center px-4">
          <p className="flex-1 text-sm font-semibold text-gray-900">
            Đơn được phân công - Việc của tôi
          </p>
        </div>
        {queueError !== null ? (
          <p className="border-t border-gray-200 px-4 py-6 text-sm text-gray-700">
            {queueError === "unauthorized" ? (
              <>
                Phiên đăng nhập đã hết hạn.{" "}
                <Link href="/api/auth/login" className="font-medium text-red-700 underline">
                  Đăng nhập lại
                </Link>{" "}
                để xem đơn được phân công từ API.
              </>
            ) : (
              "Không tải được đơn được phân công. Tải lại trang để thử lại."
            )}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 px-4 py-2">
              <p className="flex-1 text-sm text-gray-700">
                Đã chọn {selectedRows.length} trên tổng {myQueue.length} đơn
              </p>
              {selectedRows.length > 0 ? (
                <Link
                  href={`/warehouse/my-work/print?orders=${encodeURIComponent(selectedOrderIds.join(","))}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-8 items-center rounded-md border border-gray-300 bg-white px-2.5 text-[13px] font-medium text-gray-700 hover:bg-gray-100"
                >
                  In phiếu đã chọn
                </Link>
              ) : (
                <span className="flex h-8 cursor-not-allowed items-center rounded-md border border-gray-300 bg-white px-2.5 text-[13px] font-medium text-gray-400 opacity-50">
                  In phiếu đã chọn
                </span>
              )}
              <button
                type="button"
                disabled={selectedRows.length === 0 || anyBusy}
                onClick={() => void submitBatchAction("start")}
                className="flex h-8 items-center rounded-md bg-primary px-2.5 text-[13px] font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {batchBusyAction === "start" ? "Đang bắt đầu..." : "Bắt đầu"}
              </button>
              <button
                type="button"
                disabled={selectedRows.length === 0 || anyBusy}
                onClick={() => void submitBatchAction("complete")}
                className="flex h-8 items-center rounded-md bg-primary px-2.5 text-[13px] font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {batchBusyAction === "complete" ? "Đang hoàn thành..." : "Hoàn thành"}
              </button>
            </div>
            <Table
              bare
              columns={queueColumns}
              rows={queuePaged}
              rowKey={(row) => row.assignment.id}
              emptyText="Chưa có đơn nào được phân công cho bạn"
            />
            <div className="border-t border-gray-200">
              <Pagination
                page={queueSafePage}
                totalPages={queueTotalPages}
                onPageChange={setQueuePage}
                range={queueRange}
              />
            </div>
            {queueErrorText !== "" && (
              <p className="border-t border-gray-200 px-4 py-3 text-sm text-red-700">
                {queueErrorText}
              </p>
            )}
            {batchResultText !== "" && (
              <p
                className={`border-t border-gray-200 px-4 py-3 text-sm ${batchResultOk ? "text-green-700" : "text-red-700"}`}
              >
                {batchResultText}
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
