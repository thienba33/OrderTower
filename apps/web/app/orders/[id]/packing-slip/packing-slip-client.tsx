// SPDX-License-Identifier: Apache-2.0
"use client";

import { useEffect, useState } from "react";
import PackingSlipSection from "@/components/PackingSlipSection";
import type { ApiInventoryItem } from "../../orders-types";
import type { ApiOrderDetail, ApiShipment } from "../order-detail-types";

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
  .packing-slip,
  .packing-slip * {
    visibility: visible;
  }
  .packing-slip {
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

      <PackingSlipSection
        order={order}
        shipments={shipments}
        products={products}
        shipmentLoadFailed={shipmentLoadFailed}
        printDate={printDate}
      />
    </div>
  );
}
