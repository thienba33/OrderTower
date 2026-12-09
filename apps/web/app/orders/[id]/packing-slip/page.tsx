// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";
import { AccessDenied } from "@/components/layout/AccessDenied";
import PackingSlipClient from "./packing-slip-client";
import type { ApiOrderDetail } from "../order-detail-types";
import type { ApiInventoryItem } from "../../orders-types";

// Gọi API, lỗi mạng thì trả null để trang quyết định hiện báo lỗi.
async function safeFetch(path: string): Promise<Response | null> {
  try {
    return await apiFetch(path);
  } catch {
    return null;
  }
}

function notFoundView(id: string) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-gray-900">Không tìm thấy đơn hàng</h1>
      <p className="text-sm text-gray-600">Mã đơn {id} không có trong hệ thống.</p>
      <Link href="/orders" className="text-sm font-medium text-red-700 underline">
        Quay lại danh sách đơn hàng
      </Link>
    </div>
  );
}

function loginView(message: string) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-gray-900">Phiếu đóng gói</h1>
      <p className="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
        {message}{" "}
        <Link href="/api/auth/login" className="font-medium text-red-700 underline">
          Đăng nhập
        </Link>{" "}
        để xem phiếu đóng gói từ API.
      </p>
    </div>
  );
}

function errorView(message: string) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-gray-900">Phiếu đóng gói</h1>
      <p className="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
        Không tải được phiếu đóng gói: {message}
      </p>
    </div>
  );
}

export default async function PackingSlipPage({ params }: { params: { id: string } }) {
  const id = params.id;
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }

  // Quyền xem phiếu giống quyền xem chi tiết đơn: vai nào xem được đơn
  // thì in được phiếu.
  if (!canAccessScreen("/orders", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Phiếu đóng gói" />;
  }

  const [orderRes, inventoryRes] = await Promise.all([
    safeFetch(`/orders/${encodeURIComponent(id)}`),
    safeFetch("/inventory"),
  ]);

  // Kiểm tra đơn trước: 404 thì hiện khung không tìm thấy, 401 thì nhắc
  // đăng nhập lại, lỗi khác thì báo lỗi.
  if (orderRes === null || !orderRes.ok) {
    if (orderRes?.status === 404) {
      return notFoundView(id);
    }
    if (orderRes?.status === 401) {
      return loginView("Phiên đăng nhập đã hết hạn.");
    }
    return errorView(
      orderRes ? "Không thực hiện được, vui lòng thử lại sau." : "Không gọi được API.",
    );
  }
  // Tên và đơn giá từng dòng tra từ kho theo SKU; kho tải lỗi thì báo
  // lỗi cả trang giống trang chi tiết đơn.
  if (inventoryRes === null || !inventoryRes.ok) {
    return errorView("Không tải được dữ liệu, vui lòng thử lại sau.");
  }

  const order: unknown = await orderRes.json().catch(() => null);
  const products: unknown = await inventoryRes.json().catch(() => null);
  if (order === null || typeof order !== "object" || !Array.isArray(products)) {
    return errorView("Không tải được dữ liệu, vui lòng thử lại sau.");
  }

  return (
    <PackingSlipClient
      order={order as ApiOrderDetail}
      products={products as ApiInventoryItem[]}
    />
  );
}
