// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { redirect } from "next/navigation";
import { ApiError, apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";
import { AccessDenied } from "@/components/layout/AccessDenied";
import OrdersClient from "./orders-client";
import type { ApiChannel, ApiInventoryItem, ApiOrder } from "./orders-types";

// Lấy 1 danh sách từ API. Lỗi HTTP hoặc dữ liệu không phải mảng thì ném
// ApiError để trang quyết định hiện nhắc đăng nhập hay báo lỗi.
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

export default async function OrdersPage({
  searchParams,
}: {
  searchParams?: { q?: string | string[]; create?: string | string[] };
}) {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }

  if (!canAccessScreen("/orders", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Đơn hàng" />;
  }

  let orders: ApiOrder[];
  let channels: ApiChannel[];
  let products: ApiInventoryItem[];
  try {
    [orders, channels, products] = await Promise.all([
      fetchList<ApiOrder>("/orders"),
      fetchList<ApiChannel>("/channels"),
      fetchList<ApiInventoryItem>("/inventory"),
    ]);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return (
        <div className="flex flex-col gap-4">
          <h1 className="text-xl font-semibold text-gray-900">Đơn hàng</h1>
          <p className="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
            Phiên đăng nhập đã hết hạn.{" "}
            <Link href="/api/auth/login" className="font-medium text-red-700 underline">
              Đăng nhập lại
            </Link>{" "}
            để xem đơn hàng từ API.
          </p>
        </div>
      );
    }
    const message =
      error instanceof Error ? error.message : "Không tải được danh sách đơn hàng.";
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold text-gray-900">Đơn hàng</h1>
        <p className="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
          Không tải được danh sách đơn hàng: {message}
        </p>
      </div>
    );
  }

  // Từ khóa tìm kiếm từ ô tìm trên header (?q=...): truyền xuống client
  // làm từ khóa ban đầu cho ô tìm của màn Đơn hàng.
  const rawQ = searchParams?.q;
  const initialSearch = Array.isArray(rawQ) ? (rawQ[0] ?? "") : (rawQ ?? "");
  // Nút Tạo đơn ở topbar (?create=1): truyền xuống client để tự mở hộp
  // thoại tạo đơn khi vào màn.
  const rawCreate = searchParams?.create;
  const initialCreateOpen =
    (Array.isArray(rawCreate) ? (rawCreate[0] ?? "") : (rawCreate ?? "")) === "1";

  return (
    <OrdersClient
      orders={orders}
      channels={channels}
      products={products}
      roles={session.roles}
      initialSearch={initialSearch}
      initialCreateOpen={initialCreateOpen}
    />
  );
}
