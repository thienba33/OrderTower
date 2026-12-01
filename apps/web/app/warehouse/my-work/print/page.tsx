// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";
import { AccessDenied } from "@/components/layout/AccessDenied";
import BatchPrintClient from "./batch-print-client";
import type { ApiOrderDetail, ApiShipment } from "../../../orders/[id]/order-detail-types";
import type { ApiInventoryItem } from "../../../orders/orders-types";

// Gọi API, lỗi mạng thì trả null để trang quyết định hiện báo lỗi.
async function safeFetch(path: string): Promise<Response | null> {
  try {
    return await apiFetch(path);
  } catch {
    return null;
  }
}

export interface BatchSlipData {
  order: ApiOrderDetail;
  shipments: ApiShipment[];
  shipmentLoadFailed: boolean;
}

export default async function BatchPrintPage({
  searchParams,
}: {
  searchParams?: { orders?: string | string[] };
}) {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }

  // Quyền in gộp giống quyền xem màn Việc của tôi: chỉ nhân viên kho
  // (và các vai được xem màn này) mới mở được trang in gộp.
  if (!canAccessScreen("/warehouse/my-work", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="In phiếu đóng gói" />;
  }

  // Mã đơn từ ?orders=DH-1001,DH-1002: bỏ trống, bỏ trùng, giữ đúng thứ
  // tự nhân viên đã tick.
  const raw = searchParams?.orders;
  const orderIds = Array.from(
    new Set(
      (Array.isArray(raw) ? raw.join(",") : (raw ?? ""))
        .split(",")
        .map((id) => id.trim())
        .filter((id) => id !== ""),
    ),
  );

  if (orderIds.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold text-gray-900">In phiếu đóng gói</h1>
        <p className="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
          Chưa chọn đơn nào để in. Quay lại màn Việc của tôi, tick các đơn
          cần in rồi bấm &ldquo;In phiếu đã chọn&rdquo;.
        </p>
        <Link
          href="/warehouse/my-work"
          className="text-sm font-medium text-red-700 underline"
        >
          Quay lại Việc của tôi
        </Link>
      </div>
    );
  }

  // Tên và đơn giá từng dòng tra từ kho theo SKU, chỉ tải 1 lần cho cả
  // lô; kho tải lỗi thì báo lỗi cả trang giống trang in 1 phiếu.
  const inventoryRes = await safeFetch("/inventory");
  if (inventoryRes === null || !inventoryRes.ok) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold text-gray-900">In phiếu đóng gói</h1>
        <p className="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
          Không tải được phiếu đóng gói: API trả về lỗi khi tải dữ liệu kho.
        </p>
      </div>
    );
  }
  const products: unknown = await inventoryRes.json().catch(() => null);
  if (!Array.isArray(products)) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold text-gray-900">In phiếu đóng gói</h1>
        <p className="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
          Không tải được phiếu đóng gói: API trả về dữ liệu không đúng dạng.
        </p>
      </div>
    );
  }

  // Tải từng đơn kèm chuyến giao; đơn nào lỗi thì ghi lại để báo, các
  // phiếu còn lại vẫn in được.
  const slips: BatchSlipData[] = [];
  const failedOrderIds: string[] = [];
  for (const id of orderIds) {
    const [orderRes, shipmentsRes] = await Promise.all([
      safeFetch(`/orders/${encodeURIComponent(id)}`),
      safeFetch(`/shipments?orderId=${encodeURIComponent(id)}`),
    ]);
    if (orderRes === null || !orderRes.ok) {
      failedOrderIds.push(id);
      continue;
    }
    const order: unknown = await orderRes.json().catch(() => null);
    if (order === null || typeof order !== "object") {
      failedOrderIds.push(id);
      continue;
    }
    let shipments: ApiShipment[] = [];
    let shipmentLoadFailed = false;
    if (shipmentsRes === null || !shipmentsRes.ok) {
      shipmentLoadFailed = true;
    } else {
      const shipmentsRaw: unknown = await shipmentsRes.json().catch(() => null);
      if (!Array.isArray(shipmentsRaw)) {
        shipmentLoadFailed = true;
      } else {
        shipments = shipmentsRaw as ApiShipment[];
      }
    }
    slips.push({
      order: order as ApiOrderDetail,
      shipments,
      shipmentLoadFailed,
    });
  }

  return (
    <BatchPrintClient
      slips={slips}
      products={products as ApiInventoryItem[]}
      failedOrderIds={failedOrderIds}
    />
  );
}
