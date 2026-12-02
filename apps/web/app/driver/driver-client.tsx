// SPDX-License-Identifier: Apache-2.0
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { DriverPhone, type DriverTab } from "@/components/driver/DriverPhone";
import { WaveMap, type WaveMapPoint } from "@/components/driver/WaveMap";
import { Pagination } from "@/components/ui/Pagination";
import { formatMoney } from "@/data/orders";
import {
  ACTIVE_SHIPMENT_STATUSES,
  DRIVER_SHIPMENT_LABEL,
  DRIVER_SHIPMENT_PILL,
  FINISHED_SHIPMENT_STATUSES,
  type ApiDispatchWaveItemDetail,
  type ApiOrderDetail,
  type ApiShipmentStatus,
  type DriverListView,
  type DriverOrderCard,
} from "./driver-types";

const PAGE_SIZE = 5;

// Lý do giao thất bại chọn nhanh; "Khác" thì nhập tay.
const FAIL_REASONS = [
  "Khách không nghe máy",
  "Khách từ chối nhận",
  "Sai địa chỉ",
  "Khách hẹn giao lại",
  "Không liên lạc được",
  "Khác",
] as const;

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

function joinAddressParts(
  parts: (string | undefined | null)[],
): string {
  const joined = parts
    .filter((part) => part !== undefined && part !== null && part.trim() !== "")
    .join(", ");
  return joined === "" ? "-" : joined;
}

function addressOfOrder(order: ApiOrderDetail): string {
  return joinAddressParts([
    order.address?.street,
    order.address?.ward,
    order.address?.district,
    order.address?.province,
  ]);
}

// 1 dòng trong hàng đợi giao: đơn trong đợt (có thứ tự giao + tọa độ)
// hoặc đơn đang giao ngoài đợt (chuyến cũ, không có tọa độ).
interface QueueItem {
  orderId: string;
  shipmentId: string;
  position: number | null;
  status: ApiShipmentStatus;
  address: string;
  deadline: string | null;
  itemsText: string;
  customer: string;
  phone: string | null;
  total: number;
  latitude: number | null;
  longitude: number | null;
}

function queueItemFromWave(item: ApiDispatchWaveItemDetail): QueueItem {
  return {
    orderId: item.orderId,
    shipmentId: item.shipmentId,
    position: item.position,
    status: item.shipment.status,
    address: addressOfOrder(item.order),
    deadline: item.order.deadline,
    itemsText: item.order.items
      .map((orderItem) => `${orderItem.sku} x${orderItem.quantity}`)
      .join(", "),
    customer: item.order.customer,
    phone: item.order.phone,
    total: item.order.total,
    latitude: item.order.addressLatitude,
    longitude: item.order.addressLongitude,
  };
}

function queueItemFromCard(card: DriverOrderCard): QueueItem {
  return {
    orderId: card.orderId,
    shipmentId: card.shipmentId,
    position: null,
    status: card.shipmentStatus,
    address: card.address,
    deadline: card.deadline,
    itemsText: card.itemsText,
    customer: card.customer,
    phone: card.phone,
    total: card.total,
    latitude: null,
    longitude: null,
  };
}

function directionsHref(item: QueueItem): string {
  if (item.latitude !== null && item.longitude !== null) {
    return `https://www.openstreetmap.org/directions?to=${item.latitude}%2C${item.longitude}`;
  }
  return `https://www.openstreetmap.org/search?query=${encodeURIComponent(
    item.address === "-" ? item.orderId : item.address,
  )}`;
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

// Lấy message lỗi từ route proxy ({message} là chuỗi).
async function errorMessage(response: Response): Promise<string> {
  const data: unknown = await response.json().catch(() => null);
  const message = (data as { message?: unknown } | null)?.message;
  return typeof message === "string" && message !== ""
    ? message
    : `Lỗi ${response.status}.`;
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
  const router = useRouter();
  const [tab, setTab] = useState<DriverTab>("orders");
  const [historyPage, setHistoryPage] = useState(1);
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyFilter, setHistoryFilter] = useState<
    "all" | "Đã giao" | "Giao thất bại"
  >("all");
  const { driver, vehicleLabel, dateLabel, cards, loadNote, wave, waveRequestPending, waveRequestPendingId } = view;

  const activeCards = useMemo(
    () => cards.filter((card) => ACTIVE_SHIPMENT_STATUSES.includes(card.shipmentStatus)),
    [cards],
  );
  const finishedCards = useMemo(
    () => cards.filter((card) => FINISHED_SHIPMENT_STATUSES.includes(card.shipmentStatus)),
    [cards],
  );

  // Hàng đợi giao duy nhất: đơn trong đợt theo thứ tự giao, rồi đơn đang
  // giao ngoài đợt (chuyến cũ, không có tọa độ). Trước đây đợt và danh
  // sách đơn liệt kê trùng nhau nên màn hình cuộn rất dài.
  const queueItems = useMemo(() => {
    const items: QueueItem[] = [];
    const waveShipmentIds = new Set(
      (wave?.items ?? []).map((item) => item.shipmentId),
    );
    for (const item of wave?.items ?? []) {
      items.push(queueItemFromWave(item));
    }
    for (const card of activeCards) {
      if (!waveShipmentIds.has(card.shipmentId)) {
        items.push(queueItemFromCard(card));
      }
    }
    return items;
  }, [wave, activeCards]);

  const remaining = useMemo(
    () => queueItems.filter((item) => !FINISHED_SHIPMENT_STATUSES.includes(item.status)),
    [queueItems],
  );
  const doneItems = useMemo(
    () => queueItems.filter((item) => FINISHED_SHIPMENT_STATUSES.includes(item.status)),
    [queueItems],
  );

  // Đơn đang chọn (bấm dòng trong hàng đợi hoặc điểm trên bản đồ). Điểm
  // giao tiếp theo là đơn đang chọn nếu còn giao, không thì đơn còn lại
  // đầu tiên; giao/thất bại xong thì tự nhảy sang điểm tiếp theo.
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const current =
    remaining.find((item) => item.orderId === selectedOrderId) ??
    remaining[0] ??
    null;

  const [mapExpanded, setMapExpanded] = useState(false);
  const [queueTab, setQueueTab] = useState<"remaining" | "done">("remaining");
  const [failOpen, setFailOpen] = useState(false);
  const [failChoice, setFailChoice] = useState<string | null>(null);
  const [failCustom, setFailCustom] = useState("");
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [justRequestedId, setJustRequestedId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (toast === null) {
      return;
    }
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  function selectOrder(orderId: string): void {
    setSelectedOrderId(orderId);
    itemRefs.current[orderId]?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  // Điểm bản đồ: chỉ đơn có tọa độ đã lưu mới lên bản đồ; đơn chưa có
  // tọa độ thì không chấm bừa, liệt kê riêng bên dưới kèm link mở
  // OpenStreetMap ngoài.
  const { mapPoints, unlocatedItems } = useMemo(() => {
    if (wave === null) {
      return { mapPoints: [] as WaveMapPoint[], unlocatedItems: [] as ApiDispatchWaveItemDetail[] };
    }
    const points: WaveMapPoint[] = [];
    const unlocated: ApiDispatchWaveItemDetail[] = [];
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
          active: current?.orderId === item.orderId,
          delivered: item.shipment.status === "Đã giao",
        });
      } else {
        unlocated.push(item);
      }
    }
    return { mapPoints: points, unlocatedItems: unlocated };
  }, [wave, current?.orderId]);

  const waveDelivered =
    wave?.items.filter((item) => item.shipment.status === "Đã giao").length ?? 0;
  const waveTotal = wave?.items.length ?? 0;
  const wavePercent =
    waveTotal === 0 ? 0 : Math.round((waveDelivered / waveTotal) * 100);
  const waveComplete =
    wave !== null && waveTotal > 0 && waveDelivered === waveTotal;
  // COD đã thu trong đợt: tổng tiền các đơn đã giao.
  const collectedCod = (wave?.items ?? [])
    .filter((item) => item.shipment.status === "Đã giao")
    .reduce((sum, item) => sum + item.order.total, 0);
  const pendingRequestId = justRequestedId ?? waveRequestPendingId;

  async function requestWave(): Promise<void> {
    setRequesting(true);
    setActionError(null);
    try {
      const response = await fetch("/api/dispatch-waves/requests", {
        method: "POST",
      });
      if (!response.ok) {
        setActionError(await errorMessage(response));
        return;
      }
      const data: unknown = await response.json().catch(() => null);
      const id = (data as { id?: unknown } | null)?.id;
      if (typeof id === "string" && id !== "") {
        setJustRequestedId(id);
        setToast(`Đã gửi yêu cầu ${id}, đang chờ điều phối.`);
      } else {
        setToast("Đã gửi yêu cầu nhận đợt mới, đang chờ điều phối.");
      }
      router.refresh();
    } catch {
      setActionError("Không gọi được máy chủ, thử lại sau.");
    } finally {
      setRequesting(false);
    }
  }

  async function deliverWithPhoto(file: File): Promise<void> {
    if (current === null) {
      return;
    }
    const { shipmentId, orderId } = current;
    setSubmittingId(shipmentId);
    setActionError(null);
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
        setActionError(await errorMessage(upload));
        return;
      }
      const uploaded: unknown = await upload.json().catch(() => null);
      const fileId = (uploaded as { id?: unknown } | null)?.id;
      if (typeof fileId !== "string" || fileId === "") {
        setActionError("API không trả về mã file bằng chứng.");
        return;
      }
      const response = await fetch(`/api/shipments/${shipmentId}/deliver`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ proofPhotoFileId: fileId }),
      });
      if (!response.ok) {
        setActionError(await errorMessage(response));
        return;
      }
      setToast(`Đã giao đơn ${orderId}.`);
      router.refresh();
    } catch {
      setActionError("Không gọi được máy chủ, thử lại sau.");
    } finally {
      setSubmittingId(null);
    }
  }

  async function failCurrent(): Promise<void> {
    if (current === null) {
      return;
    }
    const reason =
      failChoice === "Khác" ? failCustom.trim() : (failChoice ?? "").trim();
    if (reason === "") {
      setActionError("Chọn lý do giao thất bại.");
      return;
    }
    const { shipmentId, orderId } = current;
    setSubmittingId(shipmentId);
    setActionError(null);
    try {
      const response = await fetch(`/api/shipments/${shipmentId}/fail`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      if (!response.ok) {
        setActionError(await errorMessage(response));
        return;
      }
      setFailOpen(false);
      setFailChoice(null);
      setFailCustom("");
      setToast(`Đã báo giao thất bại đơn ${orderId}.`);
      router.refresh();
    } catch {
      setActionError("Không gọi được máy chủ, thử lại sau.");
    } finally {
      setSubmittingId(null);
    }
  }

  // Tab Lịch sử: tìm theo mã đơn + lọc theo trạng thái kết thúc.
  const filteredFinished = useMemo(() => {
    const keyword = historyQuery.trim().toLowerCase();
    return finishedCards.filter((card) => {
      if (historyFilter !== "all" && card.shipmentStatus !== historyFilter) {
        return false;
      }
      return keyword === "" || card.orderId.toLowerCase().includes(keyword);
    });
  }, [finishedCards, historyQuery, historyFilter]);
  useEffect(() => {
    setHistoryPage(1);
  }, [historyQuery, historyFilter]);
  const historyTotalPages = Math.max(1, Math.ceil(filteredFinished.length / PAGE_SIZE));
  const historySafePage = Math.min(historyPage, historyTotalPages);
  const historyPaged = filteredFinished.slice((historySafePage - 1) * PAGE_SIZE, historySafePage * PAGE_SIZE);

  const deliveringCount = cards.filter((card) => card.shipmentStatus === "Đang giao").length;
  const waitingCount = cards.filter((card) => card.shipmentStatus === "Chờ điều xe").length;
  const deliveredCount = cards.filter((card) => card.shipmentStatus === "Đã giao").length;
  const failedCount = cards.filter((card) => card.shipmentStatus === "Giao thất bại").length;

  const telHref =
    current?.phone == null
      ? null
      : `tel:${current.phone.replace(/\s+/g, "")}`;
  const queueRows = queueTab === "remaining" ? remaining : doneItems;

  return (
    <DriverPhone activeTab={tab} onTab={setTab}>
      {tab === "orders" && (
        <div className="relative flex min-h-0 flex-1 flex-col">
          {/* Đầu màn cố định: tài xế, đợt giao, tiến độ, COD đã thu. */}
          <div className="shrink-0 border-b border-slate-200 bg-white px-4 pb-3 pt-3">
            <div className="flex items-center gap-2">
              <p className="min-w-0 flex-1 truncate text-base font-semibold text-slate-900 tabular-nums">
                {driver.name} · {driver.id}
              </p>
              {vehicleLabel !== "" && (
                <span className="shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-600">
                  {vehicleLabel}
                </span>
              )}
            </div>
            {wave !== null && (
              <div className="mt-2 flex flex-col gap-1.5">
                <div className="flex items-center gap-2 text-xs tabular-nums">
                  <p className="min-w-0 flex-1 font-medium text-slate-700">
                    Đợt {wave.id} · Đã giao {waveDelivered}/{waveTotal} ({wavePercent}%)
                  </p>
                  <p className="shrink-0 font-semibold text-slate-900">
                    Đã thu {formatMoney(collectedCod)}
                  </p>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-2 rounded-full bg-primary transition-[width]"
                    style={{ width: `${wavePercent}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Bản đồ đợt giao: dải 132px, mở rộng được khi cần. */}
          {wave !== null && (
            <div className="shrink-0 px-4 pt-3">
              <div className="mb-1.5 flex items-center gap-2">
                <p className="min-w-0 flex-1 text-xs font-semibold text-slate-700">
                  Bản đồ đợt giao
                </p>
                <button
                  type="button"
                  onClick={() => setMapExpanded((prev) => !prev)}
                  className="shrink-0 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {mapExpanded ? "Thu gọn" : "Mở rộng"}
                </button>
              </div>
              {mapPoints.length > 0 ? (
                <WaveMap
                  points={mapPoints}
                  selectedOrderId={selectedOrderId}
                  onSelect={selectOrder}
                  heightClass={mapExpanded ? "h-72" : "h-[132px]"}
                />
              ) : (
                <p className="text-xs leading-relaxed text-slate-600">
                  Chưa có đơn nào trong đợt có tọa độ để hiện trên bản đồ. Tọa độ
                  được lấy lúc tách/xác nhận địa chỉ; đơn chưa có tọa độ xem ở danh
                  sách bên dưới.
                </p>
              )}
              {unlocatedItems.length > 0 && (
                <div className="mt-1.5 flex flex-col gap-1 rounded-lg border border-amber-200 bg-amber-50 p-2.5">
                  <p className="text-xs font-semibold text-amber-800">
                    {unlocatedItems.length} đơn chưa có tọa độ (không hiện trên bản đồ):
                  </p>
                  {unlocatedItems.map((item) => {
                    const address = addressOfOrder(item.order);
                    return (
                      <p key={item.shipmentId} className="text-xs leading-relaxed text-amber-800">
                        <span className="font-medium tabular-nums">{item.orderId}</span>
                        {address !== "-" ? ` - ${address}` : ""}{" "}
                        <a
                          href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(address === "-" ? item.orderId : address)}`}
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
            </div>
          )}

          {loadNote !== null && (
            <p className="shrink-0 px-4 pt-2 text-xs text-gray-500">{loadNote}</p>
          )}

          {/* Chưa có đợt: dải gọn xin đợt mới, không chiếm cả màn hình. */}
          {wave === null && (
            <div className="shrink-0 px-4 pt-3">
              {waveRequestPending ? (
                <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
                  {pendingRequestId !== null
                    ? `Đã gửi yêu cầu ${pendingRequestId}, đang chờ điều phối.`
                    : "Đã gửi yêu cầu nhận đợt mới, đang chờ Điều phối viên chia đợt."}
                </p>
              ) : (
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
                  <p className="min-w-0 flex-1 text-xs leading-relaxed text-slate-600">
                    Bạn chưa có đợt giao nào.
                  </p>
                  <button
                    type="button"
                    onClick={() => void requestWave()}
                    disabled={requesting}
                    className="flex h-9 shrink-0 items-center justify-center rounded-md bg-primary px-3 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {requesting ? "Đang gửi..." : "Yêu cầu nhận đợt mới"}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 1 thẻ điểm giao tiếp theo duy nhất. */}
          <div className="shrink-0 px-4 pt-3">
            {wave !== null && waveComplete ? (
              <div className="flex flex-col gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5">
                <p className="text-sm font-semibold text-emerald-800">
                  Đã giao hết đợt {wave.id} ({waveDelivered}/{waveTotal} đơn)
                </p>
                <p className="text-xs leading-relaxed text-emerald-700">
                  Đã thu {formatMoney(collectedCod)}.
                </p>
                {waveRequestPending ? (
                  <p className="text-xs leading-relaxed text-slate-600">
                    {pendingRequestId !== null
                      ? `Đã gửi yêu cầu ${pendingRequestId}, đang chờ điều phối.`
                      : "Đã gửi yêu cầu nhận đợt mới, đang chờ Điều phối viên chia đợt."}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => void requestWave()}
                    disabled={requesting}
                    className="flex h-10 items-center justify-center rounded-md bg-primary text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {requesting ? "Đang gửi..." : "Yêu cầu nhận đợt mới"}
                  </button>
                )}
              </div>
            ) : current !== null ? (
              <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3.5">
                <div className="flex items-center gap-2">
                  {current.position !== null && (
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-white tabular-nums">
                      {current.position + 1}
                    </span>
                  )}
                  <p className="min-w-0 flex-1 text-sm font-semibold text-slate-900 tabular-nums">
                    {current.orderId}
                  </p>
                  <span className={`flex h-6 shrink-0 items-center justify-center rounded-full px-2.5 text-xs font-medium ${DRIVER_SHIPMENT_PILL[current.status]}`}>
                    {DRIVER_SHIPMENT_LABEL[current.status]}
                  </span>
                </div>
                <p className="text-[13px] font-medium text-slate-800">
                  {current.customer} · {current.phone ?? "-"}
                </p>
                <p className="text-xs leading-relaxed text-slate-600">{current.address}</p>
                <p className="text-xs text-slate-600 tabular-nums">
                  Mốc giao: {formatTime(current.deadline)} · {current.itemsText} · Thu hộ: {formatMoney(current.total)}
                </p>
                <Link
                  href={`/driver/${current.orderId}`}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Xem chi tiết đơn
                </Link>
              </div>
            ) : wave !== null ? (
              <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
                Đã hết đơn đang giao trong đợt. Các đơn giao thất bại nằm ở tab Đã xong bên dưới, Điều phối viên sẽ xử lý tiếp.
              </p>
            ) : null}
          </div>

          {/* Hàng đợi: dòng gọn 56px, cuộn trong vùng riêng, 2 tab. */}
          <div className="flex min-h-0 flex-1 flex-col px-4 pt-3">
            <div className="flex shrink-0 gap-1.5 pb-2">
              {([
                ["remaining", `Còn lại (${remaining.length})`],
                ["done", `Đã xong (${doneItems.length})`],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={queueTab === value}
                  onClick={() => setQueueTab(value)}
                  className={`h-8 rounded-full border px-3 text-xs font-medium ${
                    queueTab === value
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pb-2">
              {queueRows.length === 0 ? (
                <p className="text-sm text-gray-500">
                  {queueTab === "remaining" ? "Không còn đơn đang giao." : "Chưa có đơn đã xong."}
                </p>
              ) : (
                queueRows.map((item) => (
                  <button
                    key={item.shipmentId}
                    ref={(element) => {
                      itemRefs.current[item.orderId] = element;
                    }}
                    type="button"
                    onClick={() => selectOrder(item.orderId)}
                    className={`flex h-14 shrink-0 items-center gap-2 rounded-lg border px-3 text-left ${
                      selectedOrderId === item.orderId
                        ? "border-amber-400 bg-amber-50 ring-2 ring-amber-400"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    <span className="w-5 shrink-0 text-xs font-semibold text-slate-500 tabular-nums">
                      {item.position !== null ? `${item.position + 1}.` : "·"}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-900 tabular-nums">
                        {item.orderId}
                      </span>
                      <span className="block truncate text-xs text-slate-500">
                        {item.address}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs font-medium text-slate-600 tabular-nums">
                      {formatTime(item.deadline)}
                    </span>
                    <span
                      className={`flex h-6 shrink-0 items-center justify-center rounded-full px-2 text-xs font-medium ${DRIVER_SHIPMENT_PILL[item.status]}`}
                    >
                      {DRIVER_SHIPMENT_LABEL[item.status]}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Bảng chọn lý do giao thất bại (mở từ thanh thao tác). */}
          {failOpen && current !== null && (
            <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-3">
              <p className="text-sm font-semibold text-slate-900">
                Lý do giao thất bại - {current.orderId}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {FAIL_REASONS.map((reason) => (
                  <button
                    key={reason}
                    type="button"
                    aria-pressed={failChoice === reason}
                    onClick={() => {
                      setFailChoice(reason);
                      setActionError(null);
                    }}
                    className={`h-8 rounded-full border px-3 text-xs font-medium ${
                      failChoice === reason
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {reason}
                  </button>
                ))}
              </div>
              {failChoice === "Khác" && (
                <input
                  value={failCustom}
                  onChange={(event) => setFailCustom(event.target.value)}
                  placeholder="Nhập lý do giao thất bại..."
                  className="mt-2 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-slate-500"
                />
              )}
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  disabled={submittingId !== null}
                  onClick={() => void failCurrent()}
                  className="flex h-10 flex-1 items-center justify-center rounded-md bg-primary text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {submittingId !== null ? "Đang gửi..." : "Xác nhận"}
                </button>
                <button
                  type="button"
                  disabled={submittingId !== null}
                  onClick={() => {
                    setFailOpen(false);
                    setFailChoice(null);
                    setFailCustom("");
                    setActionError(null);
                  }}
                  className="flex h-10 flex-1 items-center justify-center rounded-md border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Hủy
                </button>
              </div>
            </div>
          )}

          {actionError !== null && (
            <p className="shrink-0 px-4 pb-1 text-xs text-red-600">{actionError}</p>
          )}

          {/* Thanh thao tác dính đáy: chỉ hiện khi còn điểm giao. */}
          {current !== null && (
            <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) {
                    void deliverWithPhoto(file);
                  }
                }}
              />
              <div className="grid grid-cols-4 gap-2">
                {telHref !== null ? (
                  <a
                    href={telHref}
                    className="flex h-11 items-center justify-center rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Gọi
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="flex h-11 items-center justify-center rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-400 disabled:opacity-50"
                  >
                    Gọi
                  </button>
                )}
                <a
                  href={directionsHref(current)}
                  target="_blank"
                  rel="noreferrer"
                  className="flex h-11 items-center justify-center rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Chỉ đường
                </a>
                <button
                  type="button"
                  disabled={submittingId !== null}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-11 items-center justify-center rounded-md bg-primary text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {submittingId === current.shipmentId ? "Đang gửi..." : "Đã giao"}
                </button>
                <button
                  type="button"
                  disabled={submittingId !== null}
                  onClick={() => {
                    setFailOpen((prev) => !prev);
                    setActionError(null);
                  }}
                  className="flex h-11 items-center justify-center rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Giao thất bại
                </button>
              </div>
            </div>
          )}

          {toast !== null && (
            <p className="absolute inset-x-3 bottom-3 z-30 rounded-md bg-slate-900 px-3 py-2 text-center text-sm text-white shadow-lg">
              {toast}
            </p>
          )}
        </div>
      )}

      {tab === "history" && (
        <div className="flex min-h-0 flex-1 flex-col">
          <MobileHeader title="Lịch sử" vehicleLabel={vehicleLabel} />
          <div className="h-px shrink-0 bg-gray-200" />
          <div className="flex shrink-0 flex-col gap-2 px-4 pt-3">
            <div className="flex flex-wrap gap-1.5">
              {([
                ["all", "Tất cả"],
                ["Đã giao", "Đã giao"],
                ["Giao thất bại", "Giao không thành công"],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={historyFilter === value}
                  onClick={() => setHistoryFilter(value)}
                  className={`h-8 rounded-full border px-3 text-xs font-medium ${
                    historyFilter === value
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              value={historyQuery}
              onChange={(event) => setHistoryQuery(event.target.value)}
              placeholder="Tìm mã đơn..."
              className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-slate-500"
            />
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
            <p className="text-sm font-semibold text-gray-900">
              {driver.name} - {dateLabel}
            </p>
            {filteredFinished.length === 0 ? (
              <p className="text-sm text-gray-500">
                {finishedCards.length === 0 ? "Chưa có đơn đã giao." : "Không có đơn phù hợp bộ lọc."}
              </p>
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
        </div>
      )}

      {tab === "profile" && (
        <div className="flex min-h-0 flex-1 flex-col">
          <MobileHeader title="Tôi" vehicleLabel={vehicleLabel} />
          <div className="h-px shrink-0 bg-gray-200" />
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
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
            <a
              href="/api/auth/logout"
              className="flex h-11 w-full items-center justify-center gap-2 rounded-md border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <LogOut size={16} aria-hidden="true" className="text-slate-500" />
              Đăng xuất
            </a>
          </div>
        </div>
      )}
    </DriverPhone>
  );
}
