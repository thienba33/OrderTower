// SPDX-License-Identifier: Apache-2.0
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DriverPhone, type DriverTab } from "@/components/driver/DriverPhone";
import { WaveMap, type WaveMapPoint } from "@/components/driver/WaveMap";
import { Pagination } from "@/components/ui/Pagination";
import {
  ACTIVE_SHIPMENT_STATUSES,
  DRIVER_SHIPMENT_LABEL,
  DRIVER_SHIPMENT_PILL,
  FINISHED_SHIPMENT_STATUSES,
  type ApiDispatchWaveDetail,
  type ApiDispatchWaveItemDetail,
  type DriverListView,
  type DriverOrderCard,
} from "./driver-types";

const PAGE_SIZE = 5;

// ISO -> "HH:mm" giờ Việt Nam, null hoặc sai thì "-".
function formatTime(iso: string | null): string {
  if (!iso) {
    return "-";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "-";
  }
  const parts = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("hour")}:${get("minute")}`;
}

function MobileHeader({ title, vehicleLabel }: { title: string; vehicleLabel: string }) {
  return (
    <div className="flex h-14 shrink-0 items-center gap-3 px-4">
      <p className="min-w-0 flex-1 text-base font-semibold text-slate-900">{title}</p>
      {vehicleLabel !== "" && (
        <span className="shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-600">
          {vehicleLabel}
        </span>
      )}
    </div>
  );
}

function ProgressCard({ cards }: { cards: DriverOrderCard[] }) {
  const delivered = cards.filter((card) => card.shipmentStatus === "Đã giao").length;
  const percent = cards.length === 0 ? 0 : Math.round((delivered / cards.length) * 100);
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-center gap-2 text-[13px] tabular-nums">
        <p className="min-w-0 flex-1 font-medium text-slate-800">
          Đã giao {delivered}/{cards.length} đơn
        </p>
        <p className="shrink-0 font-semibold text-slate-900">{percent}%</p>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
        <div className="h-2 rounded-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

function OrderCard({ card, primary }: { card: DriverOrderCard; primary: boolean }) {
  const buttonClass = `flex h-11 w-full items-center justify-center rounded-md text-sm font-medium ${
    primary ? "bg-primary text-white hover:bg-slate-800" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
  }`;
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3.5">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-sm font-semibold text-slate-900 tabular-nums">{card.orderId}</p>
        <span className={`flex h-6 shrink-0 items-center justify-center rounded-full px-2.5 text-xs font-medium ${DRIVER_SHIPMENT_PILL[card.shipmentStatus]}`}>
          {DRIVER_SHIPMENT_LABEL[card.shipmentStatus]}
        </span>
      </div>
      <p className="text-xs leading-relaxed text-slate-600">{card.address}</p>
      <div className="flex items-center gap-2 text-xs tabular-nums">
        <p className="min-w-0 flex-1 text-slate-500">Mốc giao: {formatTime(card.deadline)}</p>
        <p className="shrink-0 font-medium text-slate-700">{card.itemsText}</p>
      </div>
      <Link href={`/driver/${card.orderId}`} className={buttonClass}>
        {card.shipmentStatus === "Đã giao" ? "Xem bằng chứng" : "Xem chi tiết"}
      </Link>
    </div>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col gap-3 p-4">
      <h1 className="text-base font-semibold text-gray-900">{title}</h1>
      <p className="text-sm text-gray-500">{children}</p>
      <Link href="/api/auth/login" className="flex h-9 items-center justify-center rounded-md bg-primary text-sm font-medium text-white hover:bg-slate-800">
        Đăng nhập
      </Link>
    </div>
  );
}

// Đợt giao của tôi: đợt đang giao hiện theo thứ tự giao, mỗi đơn có nút
// Đã giao (chọn ảnh bằng chứng rồi gọi API giao hàng) và Giao thất bại
// (nhập lý do rồi gọi API báo thất bại); giao xong đợt thì hiện nút yêu
// cầu nhận đợt mới.
function WaveSection({
  wave,
  waveRequestPending,
}: {
  wave: ApiDispatchWaveDetail | null;
  waveRequestPending: boolean;
}) {
  const router = useRouter();
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [failingId, setFailingId] = useState<string | null>(null);
  const [failReason, setFailReason] = useState("");
  const [waveError, setWaveError] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);
  // Đơn đang chọn trên bản đồ: bấm điểm thì sáng dòng đơn đó trong danh
  // sách và cuộn tới dòng đó; bấm lại dòng khác thì đổi điểm sáng.
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const itemRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});

  function selectOrder(orderId: string): void {
    setSelectedOrderId(orderId);
    itemRefs.current[orderId]?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  // Lấy message lỗi từ route proxy ({message} là chuỗi).
  async function errorMessage(response: Response): Promise<string> {
    const data: unknown = await response.json().catch(() => null);
    const message = (data as { message?: unknown } | null)?.message;
    return typeof message === "string" && message !== ""
      ? message
      : `Lỗi ${response.status}.`;
  }

  async function requestWave(): Promise<void> {
    setRequesting(true);
    setWaveError(null);
    try {
      const response = await fetch("/api/dispatch-waves/requests", {
        method: "POST",
      });
      if (!response.ok) {
        setWaveError(await errorMessage(response));
        return;
      }
      router.refresh();
    } catch {
      setWaveError("Không gọi được máy chủ, thử lại sau.");
    } finally {
      setRequesting(false);
    }
  }

  async function deliverWithPhoto(
    shipmentId: string,
    orderId: string,
    file: File,
  ): Promise<void> {
    setSubmittingId(shipmentId);
    setWaveError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", "proof_photo");
      form.append("orderId", orderId);
      const upload = await fetch("/api/files", {
        method: "POST",
        body: form,
      });
      if (!upload.ok) {
        setWaveError(await errorMessage(upload));
        return;
      }
      const uploaded: unknown = await upload.json().catch(() => null);
      const fileId = (uploaded as { id?: unknown } | null)?.id;
      if (typeof fileId !== "string" || fileId === "") {
        setWaveError("API không trả về mã file bằng chứng.");
        return;
      }
      const response = await fetch(`/api/shipments/${shipmentId}/deliver`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ proofPhotoFileId: fileId }),
      });
      if (!response.ok) {
        setWaveError(await errorMessage(response));
        return;
      }
      router.refresh();
    } catch {
      setWaveError("Không gọi được máy chủ, thử lại sau.");
    } finally {
      setSubmittingId(null);
    }
  }

  async function failShipment(shipmentId: string): Promise<void> {
    if (failReason.trim() === "") {
      setWaveError("Nhập lý do giao thất bại.");
      return;
    }
    setSubmittingId(shipmentId);
    setWaveError(null);
    try {
      const response = await fetch(`/api/shipments/${shipmentId}/fail`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason: failReason.trim() }),
      });
      if (!response.ok) {
        setWaveError(await errorMessage(response));
        return;
      }
      setFailingId(null);
      setFailReason("");
      router.refresh();
    } catch {
      setWaveError("Không gọi được máy chủ, thử lại sau.");
    } finally {
      setSubmittingId(null);
    }
  }

  // Điểm bản đồ: chỉ đơn có tọa độ đã lưu mới lên bản đồ; đơn chưa có
  // tọa độ thì không chấm bừa, liệt kê riêng bên dưới kèm link mở
  // OpenStreetMap ngoài. Tính 1 lần theo đợt giao để gõ ô khác không
  // vẽ lại marker. Đặt trước early return vì hook không được gọi có
  // điều kiện; khi chưa có đợt thì trả rỗng.
  const { mapPoints, unlocatedItems } = useMemo(() => {
    if (wave === null) {
      return { mapPoints: [] as WaveMapPoint[], unlocatedItems: [] as ApiDispatchWaveItemDetail[] };
    }
    const points: WaveMapPoint[] = [];
    const unlocated: typeof wave.items = [];
    for (const item of wave.items) {
      const latitude = item.order.addressLatitude;
      const longitude = item.order.addressLongitude;
      if (
        typeof latitude === "number" &&
        typeof longitude === "number" &&
        Number.isFinite(latitude) &&
        Number.isFinite(longitude)
      ) {
        points.push({
          orderId: item.orderId,
          position: item.position,
          latitude,
          longitude,
          active: item.shipment.status === "Đang giao",
          delivered: item.shipment.status === "Đã giao",
        });
      } else {
        unlocated.push(item);
      }
    }
    return { mapPoints: points, unlocatedItems: unlocated };
  }, [wave]);

  if (wave === null) {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3.5">
        <p className="text-sm font-semibold text-slate-900">Đợt giao của tôi</p>
        {waveRequestPending ? (
          <p className="text-xs leading-relaxed text-slate-600">
            Đã gửi yêu cầu nhận đợt mới, đang chờ Điều phối viên chia đợt.
          </p>
        ) : (
          <>
            <p className="text-xs leading-relaxed text-slate-600">
              Bạn chưa có đợt giao nào. Giao xong đợt trước mới yêu cầu nhận đợt mới được.
            </p>
            <button
              type="button"
              onClick={requestWave}
              disabled={requesting}
              className="flex h-10 items-center justify-center rounded-md bg-primary text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {requesting ? "Đang gửi..." : "Yêu cầu nhận đợt mới"}
            </button>
          </>
        )}
        {waveError !== null && <p className="text-xs text-red-600">{waveError}</p>}
      </div>
    );
  }

  const delivered = wave.items.filter(
    (item) => item.shipment.status === "Đã giao",
  ).length;
  const percent =
    wave.items.length === 0
      ? 0
      : Math.round((delivered / wave.items.length) * 100);

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3.5">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-sm font-semibold text-slate-900">
          Đợt giao của tôi - {wave.id}
        </p>
        <span className="shrink-0 text-xs font-medium text-slate-700 tabular-nums">
          Đã giao {delivered}/{wave.items.length} ({percent}%)
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
        <div className="h-2 rounded-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />
      </div>
      {waveError !== null && <p className="text-xs text-red-600">{waveError}</p>}
      {mapPoints.length > 0 ? (
        <WaveMap
          points={mapPoints}
          selectedOrderId={selectedOrderId}
          onSelect={selectOrder}
        />
      ) : (
        <p className="text-xs leading-relaxed text-slate-600">
          Chưa có đơn nào trong đợt có tọa độ để hiện trên bản đồ. Tọa độ
          được lấy lúc tách/xác nhận địa chỉ; đơn chưa có tọa độ xem ở danh
          sách bên dưới.
        </p>
      )}
      {unlocatedItems.length > 0 && (
        <div className="flex flex-col gap-1.5 rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs font-semibold text-amber-800">
            {unlocatedItems.length} đơn chưa có tọa độ (không hiện trên bản đồ):
          </p>
          {unlocatedItems.map((item) => {
            const address = [
              item.order.address?.street,
              item.order.address?.ward,
              item.order.address?.district,
              item.order.address?.province,
            ]
              .filter((part) => part !== undefined && part.trim() !== "")
              .join(", ");
            return (
              <p key={item.shipmentId} className="text-xs leading-relaxed text-amber-800">
                <span className="font-medium tabular-nums">{item.orderId}</span>
                {address !== "" ? ` - ${address}` : ""}{" "}
                <a
                  href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(address === "" ? item.orderId : address)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium underline"
                >
                  Xem trên OpenStreetMap
                </a>
              </p>
            );
          })}
        </div>
      )}
      {wave.items.map((item) => {
        const address = [
          item.order.address?.street,
          item.order.address?.ward,
          item.order.address?.district,
          item.order.address?.province,
        ]
          .filter((part) => part !== undefined && part.trim() !== "")
          .join(", ");
        const isDelivering = item.shipment.status === "Đang giao";
        const isFailing = failingId === item.shipmentId;
        return (
          <div
            key={item.shipmentId}
            ref={(element) => {
              itemRefs.current[item.orderId] = element;
            }}
            className={`flex flex-col gap-2 rounded-lg border p-3 ${
              selectedOrderId === item.orderId
                ? "border-amber-400 bg-amber-50 ring-2 ring-amber-400"
                : "border-slate-200 bg-slate-50"
            }`}
          >
            <div className="flex items-center gap-2">
              <span className="w-5 shrink-0 text-xs font-semibold text-slate-500 tabular-nums">
                {item.position + 1}.
              </span>
              <p className="min-w-0 flex-1 text-sm font-semibold text-slate-900 tabular-nums">
                {item.orderId}
              </p>
              <span
                className={`flex h-6 shrink-0 items-center justify-center rounded-full px-2.5 text-xs font-medium ${DRIVER_SHIPMENT_PILL[item.shipment.status]}`}
              >
                {DRIVER_SHIPMENT_LABEL[item.shipment.status]}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              {address === "" ? "-" : address}
            </p>
            <p className="text-xs text-slate-500">
              Mốc giao: {formatTime(item.order.deadline)} -{" "}
              {item.order.items.map((orderItem) => `${orderItem.sku} x${orderItem.quantity}`).join(", ")}
            </p>
            {isDelivering && (
              <div className="flex flex-col gap-2">
                <div className="flex gap-2">
                  <input
                    ref={(element) => {
                      fileInputs.current[item.shipmentId] = element;
                    }}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      if (file) {
                        void deliverWithPhoto(item.shipmentId, item.orderId, file);
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={submittingId !== null}
                    onClick={() => fileInputs.current[item.shipmentId]?.click()}
                    className="flex h-10 flex-1 items-center justify-center rounded-md bg-primary text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {submittingId === item.shipmentId ? "Đang gửi..." : "Đã giao"}
                  </button>
                  <button
                    type="button"
                    disabled={submittingId !== null}
                    onClick={() => {
                      setFailingId(isFailing ? null : item.shipmentId);
                      setFailReason("");
                      setWaveError(null);
                    }}
                    className="flex h-10 flex-1 items-center justify-center rounded-md border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Giao thất bại
                  </button>
                </div>
                {isFailing && (
                  <div className="flex gap-2">
                    <input
                      value={failReason}
                      onChange={(event) => setFailReason(event.target.value)}
                      placeholder="Lý do giao thất bại..."
                      className="h-10 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-slate-500"
                    />
                    <button
                      type="button"
                      disabled={submittingId !== null}
                      onClick={() => void failShipment(item.shipmentId)}
                      className="flex h-10 shrink-0 items-center justify-center rounded-md bg-primary px-3 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      Xác nhận
                    </button>
                  </div>
                )}
              </div>
            )}
            <Link
              href={`/driver/${item.orderId}`}
              className="flex h-9 items-center justify-center rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Xem chi tiết đơn
            </Link>
          </div>
        );
      })}
    </div>
  );
}

export default function DriverClient({ view }: { view: DriverListView }) {
  const [tab, setTab] = useState<DriverTab>("orders");

  if (view.kind === "login") {
    return (
      <DriverPhone activeTab="orders" onTab={setTab}>
        <MobileHeader title="Đơn của tôi" vehicleLabel="" />
        <div className="h-px shrink-0 bg-gray-200" />
        <Notice title="Chưa đăng nhập">
          Bạn chưa đăng nhập. Đăng nhập để xem đơn giao hàng của bạn.
        </Notice>
      </DriverPhone>
    );
  }

  if (view.kind === "no-driver") {
    return (
      <DriverPhone activeTab="orders" onTab={setTab}>
        <MobileHeader title="Đơn của tôi" vehicleLabel="" />
        <div className="h-px shrink-0 bg-gray-200" />
        <div className="flex flex-1 flex-col gap-3 p-4">
          <h1 className="text-base font-semibold text-gray-900">Chưa gắn tài xế</h1>
          <p className="text-sm text-gray-500">
            Tài khoản này chưa gắn với tài xế nào.
          </p>
        </div>
      </DriverPhone>
    );
  }

  if (view.kind === "error") {
    return (
      <DriverPhone activeTab="orders" onTab={setTab}>
        <MobileHeader title="Đơn của tôi" vehicleLabel="" />
        <div className="h-px shrink-0 bg-gray-200" />
        <div className="flex flex-1 flex-col gap-3 p-4">
          <h1 className="text-base font-semibold text-gray-900">Không tải được danh sách</h1>
          <p className="text-sm text-gray-500">{view.message}</p>
        </div>
      </DriverPhone>
    );
  }

  return <DriverListOk view={view} />;
}

function DriverListOk({ view }: { view: Extract<DriverListView, { kind: "ok" }> }) {
  const [tab, setTab] = useState<DriverTab>("orders");
  const [activePage, setActivePage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<
    "all" | "Đang giao" | "Chờ điều xe"
  >("all");
  const [query, setQuery] = useState("");
  const { driver, vehicleLabel, dateLabel, cards, loadNote, wave, waveRequestPending } = view;
  const activeCards = useMemo(
    () => cards.filter((card) => ACTIVE_SHIPMENT_STATUSES.includes(card.shipmentStatus)),
    [cards],
  );
  const finishedCards = useMemo(
    () => cards.filter((card) => FINISHED_SHIPMENT_STATUSES.includes(card.shipmentStatus)),
    [cards],
  );
  const filteredActiveCards = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return activeCards.filter((card) => {
      if (statusFilter !== "all" && card.shipmentStatus !== statusFilter) {
        return false;
      }
      return keyword === "" || card.orderId.toLowerCase().includes(keyword);
    });
  }, [activeCards, query, statusFilter]);
  useEffect(() => {
    setActivePage(1);
  }, [query, statusFilter]);
  // Đơn của 1 tài xế tích lũy theo ngày nên phân trang 5 thẻ/trang cho cả
  // tab đơn đang giao và tab lịch sử; mỗi tab giữ trang riêng.
  const activeTotalPages = Math.max(1, Math.ceil(filteredActiveCards.length / PAGE_SIZE));
  const activeSafePage = Math.min(activePage, activeTotalPages);
  const activePaged = filteredActiveCards.slice((activeSafePage - 1) * PAGE_SIZE, activeSafePage * PAGE_SIZE);
  const historyTotalPages = Math.max(1, Math.ceil(finishedCards.length / PAGE_SIZE));
  const historySafePage = Math.min(historyPage, historyTotalPages);
  const historyPaged = finishedCards.slice((historySafePage - 1) * PAGE_SIZE, historySafePage * PAGE_SIZE);
  const deliveringCount = cards.filter((card) => card.shipmentStatus === "Đang giao").length;
  const waitingCount = cards.filter((card) => card.shipmentStatus === "Chờ điều xe").length;
  const deliveredCount = cards.filter((card) => card.shipmentStatus === "Đã giao").length;
  const failedCount = cards.filter((card) => card.shipmentStatus === "Giao thất bại").length;

  // Nút đỏ cho đơn đang giao và đơn chờ điều xe có mốc giao sớm nhất.
  const earliestWaitingId = useMemo(() => {
    const waiting = activeCards.filter((card) => card.shipmentStatus === "Chờ điều xe");
    return waiting.length === 0 ? null : waiting[0].orderId;
  }, [activeCards]);

  return (
    <DriverPhone activeTab={tab} onTab={setTab}>
      {tab === "orders" && (
        <>
          <MobileHeader title="Đơn của tôi" vehicleLabel={vehicleLabel} />
          <div className="h-px shrink-0 bg-gray-200" />
          <div className="flex flex-1 flex-col gap-3 p-4">
            <p className="text-sm font-semibold text-gray-900">
              {driver.name} - {dateLabel}
            </p>
            <WaveSection wave={wave} waveRequestPending={waveRequestPending} />
            <ProgressCard cards={cards} />
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap gap-1.5">
                {([
                  ["all", "Tất cả"],
                  ["Đang giao", "Đang giao"],
                  ["Chờ điều xe", "Chờ điều xe"],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={statusFilter === value}
                    onClick={() => setStatusFilter(value)}
                    className={`h-8 rounded-full border px-3 text-xs font-medium ${
                      statusFilter === value
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Tìm mã đơn..."
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-slate-500"
              />
            </div>
            {loadNote !== null && (
              <p className="text-xs text-gray-500">{loadNote}</p>
            )}
            {filteredActiveCards.length === 0 ? (
              <p className="text-sm text-gray-500">
                {activeCards.length === 0
                  ? "Chưa có đơn đang giao."
                  : "Không có đơn phù hợp bộ lọc."}
              </p>
            ) : (
              <>
                {activePaged.map((card) => (
                  <OrderCard
                    key={card.shipmentId}
                    card={card}
                    primary={card.shipmentStatus === "Đang giao" || card.orderId === earliestWaitingId}
                  />
                ))}
                <div className="flex justify-center pt-1">
                  <Pagination page={activeSafePage} totalPages={activeTotalPages} onPageChange={setActivePage} />
                </div>
              </>
            )}
          </div>
        </>
      )}

      {tab === "history" && (
        <>
          <MobileHeader title="Lịch sử" vehicleLabel={vehicleLabel} />
          <div className="h-px shrink-0 bg-gray-200" />
          <div className="flex flex-1 flex-col gap-3 p-4">
            <p className="text-sm font-semibold text-gray-900">
              {driver.name} - {dateLabel}
            </p>
            {finishedCards.length === 0 ? (
              <p className="text-sm text-gray-500">Chưa có đơn đã giao.</p>
            ) : (
              <>
                {historyPaged.map((card) => (
                  <OrderCard key={card.shipmentId} card={card} primary={false} />
                ))}
                <div className="flex justify-center pt-1">
                  <Pagination page={historySafePage} totalPages={historyTotalPages} onPageChange={setHistoryPage} />
                </div>
              </>
            )}
          </div>
        </>
      )}

      {tab === "profile" && (
        <>
          <MobileHeader title="Tôi" vehicleLabel={vehicleLabel} />
          <div className="h-px shrink-0 bg-gray-200" />
          <div className="flex flex-1 flex-col gap-3 p-4">
            <div className="flex flex-col gap-1 rounded-lg border border-gray-200 bg-white p-3">
              <p className="text-base font-semibold text-gray-900">{driver.name}</p>
              <p className="text-sm text-gray-500">Tài xế - {vehicleLabel}</p>
              <p className="text-sm text-gray-500">SĐT: {driver.phone}</p>
              <p className="text-sm text-gray-500">
                Trạng thái: {driver.status} - {dateLabel}
              </p>
            </div>
            <ProgressCard cards={cards} />
            <div className="flex flex-col gap-1 rounded-lg border border-gray-200 bg-white p-3 text-sm text-gray-700">
              <p>Đang giao: {deliveringCount} đơn</p>
              <p>Chờ điều xe: {waitingCount} đơn</p>
              <p>Đã giao: {deliveredCount} đơn</p>
              <p>Giao không thành công: {failedCount} đơn</p>
            </div>
          </div>
        </>
      )}
    </DriverPhone>
  );
}
