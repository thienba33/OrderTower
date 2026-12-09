// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { redirect } from "next/navigation";
import { ApiError, apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";
import { AccessDenied } from "@/components/layout/AccessDenied";
import MyWorkClient from "./my-work-client";
import type { ApiWaveRequest } from "../../distribution/distribution-types";
import type { PackingQueueError } from "../warehouse-types";
import type { ApiAssignment } from "../../customer-care/customer-care-types";
import type { ApiOrder } from "../../orders/orders-types";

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

export default async function WarehouseMyWorkPage() {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }

  if (!canAccessScreen("/warehouse/my-work", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Việc của tôi - Đơn được phân công" />;
  }

  // Hàng đợi phân đơn của nhân viên kho: chỉ tải phân đơn kho của chính
  // người đăng nhập và danh sách đơn để nối thông tin; lỗi tải thì hiện
  // trạng thái lỗi ở màn, không chặn trang.
  let myAssignments: ApiAssignment[] = [];
  let myOrders: ApiOrder[] = [];
  let queueError: PackingQueueError | null = null;
  try {
    const [assignmentList, orderList] = await Promise.all([
      fetchList<ApiAssignment>(
        `/assignments?kind=warehouse&assignedTo=${encodeURIComponent(session.username)}`,
      ),
      fetchList<ApiOrder>("/orders"),
    ]);
    myAssignments = assignmentList;
    myOrders = orderList;
  } catch (error) {
    queueError =
      error instanceof ApiError && error.status === 401
        ? "unauthorized"
        : "load-failed";
  }

  // Yêu cầu nhận đợt mới đang chờ của chính người đăng nhập (API chỉ trả
  // yêu cầu của mình với vai nhân viên kho). Lỗi tải thì nút gửi vẫn hiện;
  // API báo 409 nếu đã gửi yêu cầu rồi.
  let pendingWaveRequest: ApiWaveRequest | null = null;
  try {
    const requests = await fetchList<ApiWaveRequest>(
      "/ai-assignments/warehouse/wave-requests",
    );
    pendingWaveRequest =
      requests.find((item) => item.status === "Chờ chia") ?? null;
  } catch {
    pendingWaveRequest = null;
  }

  return (
    <MyWorkClient
      myAssignments={myAssignments}
      myOrders={myOrders}
      queueError={queueError}
      username={session.username}
      pendingWaveRequest={pendingWaveRequest}
    />
  );
}
