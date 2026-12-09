// SPDX-License-Identifier: Apache-2.0
import { redirect } from "next/navigation";
import { ApiError, apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";
import { AccessDenied } from "@/components/layout/AccessDenied";
import DispatchWavesClient from "./dispatch-waves-client";
import type {
  ApiDispatchWave,
  ApiDispatchWaveRequest,
  ApiDriver,
  ApiOrder,
  ApiShipment,
  ApiVehicle,
  DispatchWavesError,
} from "./dispatch-waves-types";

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

export default async function DispatchWavesPage() {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }

  // Quyền xem màn lấy từ lib/roles.ts (Điều phối viên, Quản trị viên,
  // Quản lý) để menu và chặn truy cập luôn khớp nhau.
  if (!canAccessScreen("/dispatch-waves", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Điều xe theo đợt" />;
  }

  // Đơn chờ điều xe, đợt đang chạy, yêu cầu nhận đợt mới, tài xế và xe
  // sẵn sàng là dữ liệu chính của màn: lỗi tải thì hiện trạng thái lỗi
  // ở bảng, không chặn trang.
  let orders: ApiOrder[] = [];
  let waves: ApiDispatchWave[] = [];
  let requests: ApiDispatchWaveRequest[] = [];
  let drivers: ApiDriver[] = [];
  let vehicles: ApiVehicle[] = [];
  let shipments: ApiShipment[] = [];
  let loadError: DispatchWavesError | null = null;
  try {
    const [orderList, waveList, requestList, driverList, vehicleList, shipmentList] =
      await Promise.all([
        fetchList<ApiOrder>("/orders"),
        fetchList<ApiDispatchWave>("/dispatch-waves"),
        fetchList<ApiDispatchWaveRequest>("/dispatch-waves/requests"),
        fetchList<ApiDriver>("/drivers?status=Sẵn sàng"),
        fetchList<ApiVehicle>("/vehicles?status=Sẵn sàng"),
        fetchList<ApiShipment>("/shipments"),
      ]);
    orders = orderList.filter((order) => order.state === "Chờ điều xe");
    waves = waveList;
    requests = requestList;
    drivers = driverList;
    vehicles = vehicleList;
    shipments = shipmentList;
  } catch (error) {
    loadError =
      error instanceof ApiError && error.status === 401
        ? "unauthorized"
        : "load-failed";
  }

  return (
    <DispatchWavesClient
      orders={orders}
      waves={waves}
      requests={requests}
      drivers={drivers}
      vehicles={vehicles}
      shipments={shipments}
      loadError={loadError}
    />
  );
}
