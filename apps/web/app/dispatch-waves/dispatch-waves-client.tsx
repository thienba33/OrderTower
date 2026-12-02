// SPDX-License-Identifier: Apache-2.0

// Màn Điều xe theo đợt của Điều phối viên: bảng đơn Chờ điều xe có
// checkbox, nút Gợi ý đợt, modal duyệt đợt (đổi tài xế/xe, bỏ/thêm đơn,
// áp dụng cả đợt 1 lần), danh sách đợt đang chạy và yêu cầu nhận đợt mới
// đang chờ. Tối đa 10 đơn một đợt.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { Table, type TableColumn } from "@/components/ui/Table";
import { ORDER_STATUS_PILL, type OrderStatus } from "@/data/orders";
import type {
  ApiDispatchCreateResult,
  ApiDispatchSuggest,
  ApiDispatchWave,
  ApiDispatchWaveRequest,
  ApiDriver,
  ApiOrder,
  ApiShipment,
  ApiVehicle,
  DispatchWaveRequestStatus,
  DispatchWaveStatus,
  DispatchWavesError,
} from "./dispatch-waves-types";

const PAGE_SIZE = 5;
const MAX_WAVE_ORDERS = 10;

const WAVE_STATUS_PILL: Record<DispatchWaveStatus, string> = {
  "Đang giao": "bg-sky-50 text-sky-700",
  "Hoàn thành": "bg-emerald-50 text-emerald-700",
};

const WAVE_REQUEST_PILL: Record<DispatchWaveRequestStatus, string> = {
  "Chờ xử lý": "bg-amber-50 text-amber-800",
  "Đã xử lý": "bg-emerald-50 text-emerald-700",
};

const VN_TIMEZONE = "Asia/Ho_Chi_Minh";

// ISO -> "DD/MM HH:mm" giờ Việt Nam, null hoặc sai thì "-".
function formatDeadline(iso: string | null): string {
  if (!iso) {
    return "-";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "-";
  }
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: VN_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

// ISO -> "DD/MM HH:mm" giờ Việt Nam, sai thì "-".
function formatDateTime(iso: string): string {
  return formatDeadline(iso);
}

function formatMoney(amount: number): string {
  return new Intl.NumberFormat("vi-VN").format(amount);
}

interface DispatchWavesClientProps {
  orders: ApiOrder[];
  waves: ApiDispatchWave[];
  requests: ApiDispatchWaveRequest[];
  drivers: ApiDriver[];
  vehicles: ApiVehicle[];
  shipments: ApiShipment[];
  loadError: DispatchWavesError | null;
}

// Lấy message lỗi từ route proxy ({message} là chuỗi).
async function errorMessage(response: Response): Promise<string> {
  const data: unknown = await response.json().catch(() => null);
  const message = (data as { message?: unknown } | null)?.message;
  return typeof message === "string" && message !== ""
    ? message
    : `Lỗi ${response.status}.`;
}

export default function DispatchWavesClient({
  orders,
  waves,
  requests,
  drivers,
  vehicles,
  shipments,
  loadError,
}: DispatchWavesClientProps) {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalDriverId, setModalDriverId] = useState("");
  const [modalVehicleId, setModalVehicleId] = useState("");
  const [addOrderId, setAddOrderId] = useState("");
  const [suggesting, setSuggesting] = useState(false);
  const [applying, setApplying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Đơn xếp theo mốc giao sớm trước, đơn không có mốc giao xếp sau cùng,
  // giống thứ tự gợi ý của API.
  const sortedOrders = useMemo(
    () =>
      [...orders].sort((a, b) => {
        if (a.deadline === null && b.deadline === null) return 0;
        if (a.deadline === null) return 1;
        if (b.deadline === null) return -1;
        return a.deadline.localeCompare(b.deadline);
      }),
    [orders],
  );
  const totalPages = Math.max(1, Math.ceil(sortedOrders.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedOrders = sortedOrders.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const driverById = useMemo(
    () => new Map(drivers.map((driver) => [driver.id, driver])),
    [drivers],
  );
  const vehicleById = useMemo(
    () => new Map(vehicles.map((vehicle) => [vehicle.id, vehicle])),
    [vehicles],
  );
  const shipmentById = useMemo(
    () => new Map(shipments.map((shipment) => [shipment.id, shipment])),
    [shipments],
  );
  const orderById = useMemo(
    () => new Map(orders.map((order) => [order.id, order])),
    [orders],
  );

  // Đợt đang chạy trước (Đang giao), rồi đợt hoàn thành, mới nhất trước.
  const sortedWaves = useMemo(
    () =>
      [...waves].sort((a, b) => {
        if (a.status !== b.status) {
          return a.status === "Đang giao" ? -1 : 1;
        }
        return b.createdAt.localeCompare(a.createdAt);
      }),
    [waves],
  );

  const selectedOrders = useMemo(
    () =>
      selected
        .map((id) => orderById.get(id))
        .filter((order): order is ApiOrder => order !== undefined),
    [selected, orderById],
  );
  const addableOrders = useMemo(
    () => sortedOrders.filter((order) => !selected.includes(order.id)),
    [sortedOrders, selected],
  );

  function toggleOrder(orderId: string, checked: boolean): void {
    setSelected((current) =>
      checked
        ? [...current, orderId].slice(0, MAX_WAVE_ORDERS)
        : current.filter((id) => id !== orderId),
    );
  }

  function togglePage(checked: boolean): void {
    setSelected((current) => {
      const pageIds = pagedOrders.map((order) => order.id);
      if (checked) {
        const merged = [...current];
        for (const id of pageIds) {
          if (!merged.includes(id) && merged.length < MAX_WAVE_ORDERS) {
            merged.push(id);
          }
        }
        return merged;
      }
      return current.filter((id) => !pageIds.includes(id));
    });
  }

  async function suggestWave(): Promise<void> {
    setSuggesting(true);
    setNotice(null);
    setError(null);
    try {
      const response = await fetch("/api/dispatch-waves/suggest", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!response.ok) {
        setError(await errorMessage(response));
        return;
      }
      const data = (await response.json()) as ApiDispatchSuggest;
      const ids = data.orders
        .map((order) => order.id)
        .filter((id) => orderById.has(id))
        .slice(0, MAX_WAVE_ORDERS);
      setSelected(ids);
      setModalDriverId(data.driverId ?? "");
      setModalVehicleId(data.vehicleId ?? "");
      setAddOrderId("");
      setModalOpen(true);
      if (ids.length === 0) {
        setNotice("Không có đơn chờ điều xe để gợi ý đợt.");
      } else if (data.driverId === null) {
        setNotice("Đã gợi ý đơn, nhưng không còn tài xế đủ điều kiện nhận đợt mới.");
      }
    } catch {
      setError("Không gọi được máy chủ, thử lại sau.");
    } finally {
      setSuggesting(false);
    }
  }

  async function applyWave(): Promise<void> {
    if (modalDriverId === "" || modalVehicleId === "") {
      setError("Chọn tài xế và xe trước khi áp dụng đợt.");
      return;
    }
    if (selectedOrders.length === 0) {
      setError("Chọn ít nhất 1 đơn trước khi áp dụng đợt.");
      return;
    }
    setApplying(true);
    setNotice(null);
    setError(null);
    try {
      const response = await fetch("/api/dispatch-waves", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          driverId: modalDriverId,
          vehicleId: modalVehicleId,
          orderIds: selectedOrders.map((order) => order.id),
        }),
      });
      if (!response.ok) {
        setError(await errorMessage(response));
        return;
      }
      const data = (await response.json()) as ApiDispatchCreateResult;
      if (data.wave === null) {
        setError(
          data.failed.length > 0
            ? `Không tạo được đợt: ${data.failed.map((item) => `${item.orderId} (${item.reason})`).join("; ")}`
            : "Không tạo được đợt.",
        );
        return;
      }
      setModalOpen(false);
      setSelected([]);
      setNotice(
        `Đã tạo đợt ${data.wave.id}: điều được ${data.dispatched.length} đơn` +
          (data.failed.length > 0
            ? `, ${data.failed.length} đơn lỗi: ${data.failed.map((item) => item.orderId).join(", ")}`
            : "") +
          ".",
      );
      router.refresh();
    } catch {
      setError("Không gọi được máy chủ, thử lại sau.");
    } finally {
      setApplying(false);
    }
  }

  const waitingColumns: TableColumn<ApiOrder>[] = [
    {
      key: "select",
      header: (
        <input
          type="checkbox"
          aria-label="Chọn tất cả đơn ở trang này"
          checked={
            pagedOrders.length > 0 &&
            pagedOrders.every((order) => selected.includes(order.id))
          }
          onChange={(event) => togglePage(event.target.checked)}
        />
      ),
      render: (order) => (
        <input
          type="checkbox"
          aria-label={`Chọn đơn ${order.id}`}
          checked={selected.includes(order.id)}
          onChange={(event) => toggleOrder(order.id, event.target.checked)}
        />
      ),
    },
    {
      key: "id",
      header: "Mã đơn",
      render: (order) => (
        <Link href={`/orders/${order.id}`} className="font-medium text-slate-900 hover:underline">
          {order.id}
        </Link>
      ),
    },
    { key: "customer", header: "Khách", render: (order) => order.customer },
    {
      key: "deadline",
      header: "Mốc giao",
      render: (order) => formatDeadline(order.deadline),
    },
    {
      key: "total",
      header: "Tổng tiền",
      align: "right",
      render: (order) => `${formatMoney(order.total)} đ`,
    },
    {
      key: "state",
      header: "Trạng thái",
      render: (order) => (
        <span
          className={`inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-2.5 text-xs font-medium ${ORDER_STATUS_PILL[order.state as OrderStatus] ?? "bg-gray-50 text-gray-700"}`}
        >
          {order.state}
        </span>
      ),
    },
  ];

  const waveColumns: TableColumn<ApiDispatchWave>[] = [
    { key: "id", header: "Mã đợt", render: (wave) => wave.id },
    {
      key: "driver",
      header: "Tài xế",
      render: (wave) => driverById.get(wave.driverId)?.name ?? wave.driverId,
    },
    {
      key: "vehicle",
      header: "Xe",
      render: (wave) => {
        const vehicle = vehicleById.get(wave.vehicleId);
        return vehicle ? `${vehicle.plate} (${vehicle.type})` : wave.vehicleId;
      },
    },
    {
      key: "progress",
      header: "Tiến độ",
      render: (wave) => {
        const delivered = wave.items.filter(
          (item) => shipmentById.get(item.shipmentId)?.status === "Đã giao",
        ).length;
        const percent =
          wave.items.length === 0
            ? 0
            : Math.round((delivered / wave.items.length) * 100);
        return (
          <span className="tabular-nums">
            {delivered}/{wave.items.length} ({percent}%)
          </span>
        );
      },
    },
    {
      key: "status",
      header: "Trạng thái",
      render: (wave) => (
        <span
          className={`inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-2.5 text-xs font-medium ${WAVE_STATUS_PILL[wave.status]}`}
        >
          {wave.status}
        </span>
      ),
    },
    {
      key: "createdAt",
      header: "Tạo lúc",
      render: (wave) => formatDateTime(wave.createdAt),
    },
  ];

  const requestColumns: TableColumn<ApiDispatchWaveRequest>[] = [
    { key: "id", header: "Mã yêu cầu", render: (request) => request.id },
    { key: "username", header: "Tài xế", render: (request) => request.username },
    {
      key: "requestedAt",
      header: "Gửi lúc",
      render: (request) => formatDateTime(request.requestedAt),
    },
    {
      key: "status",
      header: "Trạng thái",
      render: (request) => (
        <span
          className={`inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-2.5 text-xs font-medium ${WAVE_REQUEST_PILL[request.status]}`}
        >
          {request.status}
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-semibold text-slate-900">Điều xe theo đợt</h1>
          <p className="text-sm text-slate-500">
            Gom tối đa {MAX_WAVE_ORDERS} đơn chờ điều xe thành 1 đợt, giao cho 1 tài xế và 1 xe.
          </p>
        </div>
        <button
          type="button"
          onClick={suggestWave}
          disabled={suggesting || sortedOrders.length === 0}
          className="flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {suggesting ? "Đang gợi ý..." : "Gợi ý đợt"}
        </button>
      </div>

      {loadError !== null && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {loadError === "unauthorized" ? (
            <>
              Hết phiên đăng nhập.{" "}
              <Link href="/api/auth/login" className="font-medium underline">
                Đăng nhập lại
              </Link>
            </>
          ) : (
            "Không tải được danh sách điều xe, thử tải lại trang."
          )}
        </div>
      )}
      {notice !== null && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {notice}
        </div>
      )}
      {error !== null && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="flex-1 text-base font-semibold text-slate-900">
            Đơn chờ điều xe ({sortedOrders.length})
          </h2>
          {selected.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setModalDriverId("");
                setModalVehicleId("");
                setAddOrderId("");
                setModalOpen(true);
              }}
              className="flex h-9 items-center justify-center rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Duyệt đợt đã chọn ({selected.length})
            </button>
          )}
        </div>
        <Table<ApiOrder>
          columns={waitingColumns}
          rows={pagedOrders}
          rowKey={(order) => order.id}
          emptyText="Không có đơn chờ điều xe."
        />
        {totalPages > 1 && (
          <div className="flex justify-center">
            <Pagination page={safePage} totalPages={totalPages} onPageChange={setPage} />
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold text-slate-900">Đợt đang chạy</h2>
        <Table<ApiDispatchWave>
          columns={waveColumns}
          rows={sortedWaves}
          rowKey={(wave) => wave.id}
          emptyText="Chưa có đợt giao nào."
        />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold text-slate-900">
          Yêu cầu nhận đợt mới ({requests.length})
        </h2>
        <Table<ApiDispatchWaveRequest>
          columns={requestColumns}
          rows={requests}
          rowKey={(request) => request.id}
          emptyText="Không có yêu cầu nhận đợt mới đang chờ."
        />
      </section>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Duyệt đợt giao"
        wide
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="flex h-10 flex-1 items-center justify-center rounded-md border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={applyWave}
              disabled={applying || selectedOrders.length === 0}
              className="flex h-10 flex-1 items-center justify-center rounded-md bg-primary text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {applying ? "Đang áp dụng..." : `Áp dụng đợt (${selectedOrders.length} đơn)`}
            </button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-slate-700">Tài xế</span>
              <select
                value={modalDriverId}
                onChange={(event) => setModalDriverId(event.target.value)}
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none focus:border-slate-500"
              >
                <option value="">Chọn tài xế</option>
                {drivers.map((driver) => (
                  <option key={driver.id} value={driver.id}>
                    {driver.name} ({driver.id})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-slate-700">Xe</span>
              <select
                value={modalVehicleId}
                onChange={(event) => setModalVehicleId(event.target.value)}
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none focus:border-slate-500"
              >
                <option value="">Chọn xe</option>
                {vehicles.map((vehicle) => (
                  <option key={vehicle.id} value={vehicle.id}>
                    {vehicle.plate} ({vehicle.type})
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-slate-700">
              Đơn trong đợt ({selectedOrders.length}/{MAX_WAVE_ORDERS})
            </p>
            {selectedOrders.length === 0 ? (
              <p className="text-sm text-slate-500">Chưa chọn đơn nào.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {selectedOrders.map((order, index) => (
                  <li
                    key={order.id}
                    className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    <span className="w-6 shrink-0 text-slate-400 tabular-nums">{index + 1}.</span>
                    <span className="min-w-0 flex-1 font-medium text-slate-900">{order.id}</span>
                    <span className="hidden text-slate-500 sm:block">{order.customer}</span>
                    <span className="shrink-0 text-slate-500">{formatDeadline(order.deadline)}</span>
                    <button
                      type="button"
                      onClick={() => toggleOrder(order.id, false)}
                      className="shrink-0 rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Bỏ
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {addableOrders.length > 0 && selectedOrders.length < MAX_WAVE_ORDERS && (
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-slate-700">Thêm đơn vào đợt</span>
              <select
                value={addOrderId}
                onChange={(event) => {
                  const id = event.target.value;
                  setAddOrderId("");
                  if (id !== "") {
                    toggleOrder(id, true);
                  }
                }}
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none focus:border-slate-500"
              >
                <option value="">Chọn đơn chờ điều xe</option>
                {addableOrders.map((order) => (
                  <option key={order.id} value={order.id}>
                    {order.id} - {order.customer} - {formatDeadline(order.deadline)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </Modal>
    </div>
  );
}
