// SPDX-License-Identifier: Apache-2.0
"use client";

import { useEffect, useMemo, useState } from "react";
import { formatMoney } from "@/data/orders";
import type { ApiInventoryItem } from "../../orders-types";
import type { ApiOrderDetail, ApiShipment } from "../order-detail-types";

// ISO -> "DD/MM/YYYY HH:mm" giờ Việt Nam, null hoặc sai thì "-".
function formatDateTime(iso: string | null): string {
  if (!iso) {
    return "-";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "-";
  }
  const parts = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("day")}/${get("month")}/${get("year")} ${get("hour")}:${get("minute")}`;
}

// Ngày hiện tại dạng "DD/MM/YYYY" giờ Việt Nam, dùng làm ngày in phiếu.
function formatPrintDate(date: Date): string {
  const parts = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("day")}/${get("month")}/${get("year")}`;
}

// CSS in riêng cho phiếu: khi in chỉ hiện phiếu, ẩn sidebar, header,
// nút in và mọi thành phần ngoài phiếu. Dùng visibility thay vì display
// để không phụ thuộc vào class của khung layout chung.
const PRINT_STYLE = `
@media print {
  body * {
    visibility: hidden;
  }
  #packing-slip,
  #packing-slip * {
    visibility: visible;
  }
  #packing-slip {
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
  }
}
`;

export default function PackingSlipClient({
  order,
  shipments,
  products,
  shipmentLoadFailed,
}: {
  order: ApiOrderDetail;
  shipments: ApiShipment[];
  products: ApiInventoryItem[];
  shipmentLoadFailed: boolean;
}) {
  // Ngày in lấy sau khi mount để giờ máy chủ lúc render và giờ trình
  // duyệt không lệch nhau gây cảnh báo hydration.
  const [printDate, setPrintDate] = useState("");
  useEffect(() => {
    setPrintDate(formatPrintDate(new Date()));
  }, []);

  const productBySku = useMemo(
    () => new Map(products.map((product) => [product.sku, product])),
    [products],
  );

  // Chuyến giao mới nhất của đơn; chưa có chuyến nào thì ghi rõ.
  const shipment = useMemo(() => {
    if (shipments.length === 0) {
      return null;
    }
    return [...shipments].sort((a, b) =>
      a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0,
    )[0];
  }, [shipments]);
  const shipmentText = shipmentLoadFailed
    ? "Không tải được chuyến giao"
    : shipment === null
      ? "Chưa điều xe"
      : `${shipment.id} - ${shipment.status}`;

  // Địa chỉ giao: ghép đường, phường, quận, tỉnh; đơn chưa tách xong
  // chỉ có chuỗi thô thì dùng chuỗi thô.
  const address = useMemo(() => {
    const parts = [
      order.address?.street,
      order.address?.ward,
      order.address?.district,
      order.address?.province,
    ].filter((part) => part !== undefined && part.trim() !== "");
    if (parts.length > 0) {
      return parts.join(", ");
    }
    const raw = order.address?.raw?.trim() ?? "";
    return raw !== "" ? raw : "-";
  }, [order.address]);

  return (
    <div className="flex flex-col gap-4">
      <style>{PRINT_STYLE}</style>
      <div className="flex items-center gap-2 print:hidden">
        <h1 className="min-w-0 flex-1 text-xl font-semibold text-gray-900">
          Phiếu đóng gói {order.id}
        </h1>
        <button
          type="button"
          onClick={() => window.print()}
          className="flex h-9 shrink-0 items-center rounded-md border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-100"
        >
          In phiếu
        </button>
      </div>

      <section
        id="packing-slip"
        aria-label="Phiếu đóng gói"
        className="rounded-lg border border-gray-300 bg-white p-6 text-gray-900"
      >
        <div className="flex items-start justify-between gap-4 border-b border-gray-900 pb-3">
          <div>
            <p className="text-lg font-bold">PHIẾU ĐÓNG GÓI</p>
            <p className="mt-1 text-sm">Mã đơn: {order.id}</p>
          </div>
          <p className="shrink-0 text-sm">Ngày in: {printDate === "" ? "-" : printDate}</p>
        </div>

        <div className="mt-4 flex flex-col gap-1.5 text-sm">
          <p>
            <span className="font-medium">Chuyến giao: </span>
            {shipmentText}
          </p>
          <p>
            <span className="font-medium">Khách hàng: </span>
            {order.customer}
          </p>
          <p>
            <span className="font-medium">SĐT: </span>
            {order.phone ?? "-"}
          </p>
          <p>
            <span className="font-medium">Địa chỉ giao: </span>
            {address}
          </p>
          <p>
            <span className="font-medium">Mốc giao hẹn: </span>
            {formatDateTime(order.deadline)}
          </p>
        </div>

        <table className="mt-4 w-full border-collapse text-sm">
          <thead>
            <tr className="border-y border-gray-900">
              <th className="py-2 pr-2 text-left font-medium">Sản phẩm</th>
              <th className="w-[70px] py-2 text-right font-medium">Số lượng</th>
              <th className="w-[120px] py-2 text-right font-medium">Đơn giá</th>
              <th className="w-[130px] py-2 text-right font-medium">Thành tiền</th>
            </tr>
          </thead>
          <tbody>
            {order.items.length === 0 && (
              <tr>
                <td colSpan={4} className="py-2 text-gray-500">
                  Không có mặt hàng.
                </td>
              </tr>
            )}
            {order.items.map((item) => {
              const product = productBySku.get(item.sku);
              const unitPrice = product?.unitPrice ?? null;
              return (
                <tr key={item.sku} className="border-b border-gray-200">
                  <td className="py-2 pr-2">
                    {product?.name ?? item.sku} ({item.sku})
                  </td>
                  <td className="py-2 text-right tabular-nums">{item.quantity}</td>
                  <td className="py-2 text-right tabular-nums">
                    {unitPrice === null ? "-" : formatMoney(unitPrice)}
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    {unitPrice === null ? "-" : formatMoney(unitPrice * item.quantity)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="mt-3 flex items-center justify-between border-t border-gray-900 pt-3">
          <p className="text-sm font-medium">Tổng tiền (COD)</p>
          <p className="text-base font-bold tabular-nums">{formatMoney(order.total)}</p>
        </div>
      </section>
    </div>
  );
}
