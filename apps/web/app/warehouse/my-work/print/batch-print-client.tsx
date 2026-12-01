// SPDX-License-Identifier: Apache-2.0
"use client";

import { useEffect, useState } from "react";
import PackingSlipSection from "@/components/PackingSlipSection";
import type { ApiInventoryItem } from "../../../orders/orders-types";
import type { BatchSlipData } from "./page";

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

// CSS in riêng cho in gộp: khi in chỉ hiện các phiếu, ẩn sidebar,
// header, nút in và mọi thành phần ngoài phiếu; mỗi phiếu 1 trang, trừ
// phiếu cuối cùng. Dùng visibility thay vì display để không phụ thuộc
// vào class của khung layout chung.
const PRINT_STYLE = `
@media print {
  body * {
    visibility: hidden;
  }
  #batch-print,
  #batch-print * {
    visibility: visible;
  }
  #batch-print {
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
  }
  .packing-slip {
    break-after: page;
    page-break-after: always;
  }
  .packing-slip:last-child {
    break-after: auto;
    page-break-after: auto;
  }
}
`;

export default function BatchPrintClient({
  slips,
  products,
  failedOrderIds,
}: {
  slips: BatchSlipData[];
  products: ApiInventoryItem[];
  failedOrderIds: string[];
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
          In gộp {slips.length} phiếu đóng gói
        </h1>
        {slips.length > 0 && (
          <button
            type="button"
            onClick={() => window.print()}
            className="flex h-9 shrink-0 items-center rounded-md border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-100"
          >
            In tất cả phiếu
          </button>
        )}
      </div>

      {failedOrderIds.length > 0 && (
        <p className="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700 print:hidden">
          Không tải được phiếu của {failedOrderIds.length} đơn:{" "}
          {failedOrderIds.join(", ")}.
        </p>
      )}

      {slips.length === 0 ? (
        <p className="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
          Không có phiếu nào để in.
        </p>
      ) : (
        <div id="batch-print" className="flex flex-col gap-4">
          {slips.map((slip) => (
            <PackingSlipSection
              key={slip.order.id}
              order={slip.order}
              shipments={slip.shipments}
              products={products}
              shipmentLoadFailed={slip.shipmentLoadFailed}
              printDate={printDate}
            />
          ))}
        </div>
      )}
    </div>
  );
}
