// SPDX-License-Identifier: Apache-2.0
import { apiFetch } from "@/lib/api";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";
import { AccessDenied } from "@/components/layout/AccessDenied";
import DriverClient from "./driver-client";
import type {
  ApiDispatchWaveDetail,
  ApiDriver,
  ApiOrderDetail,
  ApiShipment,
  ApiVehicle,
  DriverListView,
  DriverOrderCard,
} from "./driver-types";
import { ACTIVE_SHIPMENT_STATUSES } from "./driver-types";

// Gọi API, lỗi mạng thì trả null để trang quyết định hiện báo lỗi.
async function safeFetch(path: string): Promise<Response | null> {
  try {
    return await apiFetch(path);
  } catch {
    return null;
  }
}

async function fetchJson(path: string): Promise<unknown> {
  const res = await safeFetch(path);
  if (res === null || !res.ok) {
    return null;
  }
  return res.json().catch(() => null);
}

// Địa chỉ nối đủ cấp, thiếu thì "-".
function joinAddress(order: ApiOrderDetail): string {
  const parts = [
    order.address?.street,
    order.address?.ward,
    order.address?.district,
    order.address?.province,
  ].filter((part) => part !== undefined && part.trim() !== "");
  return parts.length > 0 ? parts.join(", ") : "-";
}

export default async function DriverPage() {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }

  // Vai không được xem màn Tài xế thì chặn trước khi khớp tài xế theo
  // username; Tài xế chỉ thấy shipment của mình.
  if (!canAccessScreen("/driver", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Tài xế" />;
  }

  // Hồ sơ tài xế của chính caller; API scope theo username, không tải toàn
  // bộ danh sách tài xế. 404 = tài khoản chưa gắn tài xế.
  const driverResponse = await safeFetch("/drivers/me");
  if (driverResponse === null) {
    return (
      <DriverClient
        view={{ kind: "error", message: "Không tải được hồ sơ tài xế." }}
      />
    );
  }
  if (driverResponse.status === 404) {
    return <DriverClient view={{ kind: "no-driver" }} />;
  }
  if (!driverResponse.ok) {
    return (
      <DriverClient
        view={{ kind: "error", message: "Không tải được hồ sơ tài xế." }}
      />
    );
  }
  const driverRaw: unknown = await driverResponse.json().catch(() => null);
  if (driverRaw === null || typeof driverRaw !== "object") {
    return (
      <DriverClient
        view={{ kind: "error", message: "Hồ sơ tài xế không đúng dạng." }}
      />
    );
  }
  const driver = driverRaw as ApiDriver;
  if (!driver.id || !driver.username) {
    return <DriverClient view={{ kind: "no-driver" }} />;
  }

  // Shipment của tài xế: API /shipments đã scope theo caller (driver-only
  // chỉ thấy shipment của chính mình).
  const shipmentsRaw = await fetchJson("/shipments");
  if (!Array.isArray(shipmentsRaw)) {
    return (
      <DriverClient
        view={{ kind: "error", message: "Không tải được danh sách giao hàng." }}
      />
    );
  }
  const shipments = shipmentsRaw as ApiShipment[];

  // Xe hiển thị: ưu tiên xe gắn với hồ sơ tài xế; nếu hồ sơ chưa gán xe
  // thì lấy xe của chuyến đang hoạt động để không hiện sai "Chưa gắn xe".
  const activeVehicleId =
    shipments.find(
      (shipment) =>
        ACTIVE_SHIPMENT_STATUSES.includes(shipment.status) &&
        shipment.vehicleId !== null,
    )?.vehicleId ?? null;
  const vehicleId = driver.vehicleId ?? activeVehicleId;
  let vehicleLabel = "Chưa gắn xe";
  if (vehicleId) {
    const vehicleRaw = await fetchJson(
      `/vehicles/${encodeURIComponent(vehicleId)}`,
    );
    if (vehicleRaw !== null && typeof vehicleRaw === "object") {
      const vehicle = vehicleRaw as ApiVehicle;
      vehicleLabel = `${vehicle.plate} (${vehicle.type})`;
    } else {
      vehicleLabel = vehicleId;
    }
  }

  // Thông tin đơn cho từng shipment; đơn nào lỗi tải thì bỏ thẻ đó và báo
  // ghi chú, không lỗi cả danh sách.
  const settled = await Promise.allSettled(
    shipments.map(async (shipment) => {
      const orderRaw = await fetchJson(`/orders/${encodeURIComponent(shipment.orderId)}`);
      if (orderRaw === null || typeof orderRaw !== "object") {
        return null;
      }
      return { shipment, order: orderRaw as ApiOrderDetail };
    }),
  );
  let loadFailed = false;
  const cards: DriverOrderCard[] = [];
  for (const result of settled) {
    if (result.status !== "fulfilled" || result.value === null) {
      loadFailed = true;
      continue;
    }
    const { shipment, order } = result.value;
    cards.push({
      orderId: order.id,
      shipmentId: shipment.id,
      shipmentStatus: shipment.status,
      address: joinAddress(order),
      deadline: order.deadline,
      itemsText: order.items.map((item) => `${item.sku} x${item.quantity}`).join(", "),
      customer: order.customer,
      phone: order.phone,
      total: order.total,
    });
  }
  // Đơn giao sớm lên trước; đơn không có mốc giao hẹn xuống cuối.
  cards.sort((a, b) => {
    if (a.deadline === null && b.deadline === null) return 0;
    if (a.deadline === null) return 1;
    if (b.deadline === null) return -1;
    return a.deadline.localeCompare(b.deadline);
  });

  const dateLabel = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date());

  // Đợt giao đang chạy của chính tài xế (kèm đơn + shipment theo thứ tự
  // giao) và yêu cầu nhận đợt mới đang chờ; lỗi tải thì coi như không có
  // đợt, không chặn danh sách đơn.
  const waveRaw = await fetchJson("/dispatch-waves/my-active");
  const wave =
    waveRaw !== null && typeof waveRaw === "object"
      ? (waveRaw as ApiDispatchWaveDetail)
      : null;
  const waveRequestsRaw = await fetchJson("/dispatch-waves/requests");
  // Mã yêu cầu đợt mới đang chờ (để hiện "Đã gửi yêu cầu DQ-..."): lấy
  // từ danh sách đã fetch sẵn, không gọi thêm endpoint nào.
  const pendingRequest = Array.isArray(waveRequestsRaw)
    ? waveRequestsRaw.find(
        (request) =>
          typeof request === "object" &&
          request !== null &&
          (request as { status?: unknown }).status === "Chờ xử lý",
      )
    : undefined;
  const waveRequestPending = pendingRequest !== undefined;
  const waveRequestPendingId =
    pendingRequest !== undefined &&
    typeof (pendingRequest as { id?: unknown }).id === "string"
      ? (pendingRequest as { id: string }).id
      : null;

  const view: DriverListView = {
    kind: "ok",
    driver,
    vehicleLabel,
    dateLabel: `Hôm nay, ${dateLabel}`,
    cards,
    loadNote: loadFailed
      ? "Không tải được thông tin một số đơn, thử tải lại trang."
      : null,
    wave,
    waveRequestPending,
    waveRequestPendingId,
  };
  return <DriverClient view={view} />;
}
