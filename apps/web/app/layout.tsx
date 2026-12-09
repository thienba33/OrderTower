// SPDX-License-Identifier: Apache-2.0
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/700.css";
import "./globals.css";
import { Shell } from "@/components/layout/Shell";
import type { MyWorkCounts } from "@/components/layout/Sidebar";
import { apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = {
  title: "OrderTower",
  icons: {
    icon: "/ordertower_favicon.png",
  },
};

// Chuông thông báo cần số chưa đọc ở mọi màn. API lỗi/session hết hạn không
// được làm hỏng layout; chỉ hiển thị 0 và để trang tự xử lý 401.
async function unreadNotifications(): Promise<number> {
  try {
    const response = await apiFetch("/notifications?limit=1");
    if (!response.ok) {
      return 0;
    }
    const data: unknown = await response.json();
    const count = (data as { unreadCount?: unknown } | null)?.unreadCount;
    return typeof count === "number" && Number.isFinite(count) ? count : 0;
  } catch {
    return 0;
  }
}

// Số việc đang chờ cho khối "Việc của tôi" ở đầu sidebar. API lỗi thì
// trả null để khối vẫn hiện mà không hiện số; trang tự xử lý 401.
async function fetchMyWorkCounts(): Promise<MyWorkCounts | null> {
  try {
    const response = await apiFetch("/my-work");
    if (!response.ok) {
      return null;
    }
    const data: unknown = await response.json();
    const counts = (data as { counts?: unknown } | null)?.counts;
    if (counts === null || typeof counts !== "object") {
      return null;
    }
    const record = counts as Record<string, unknown>;
    const total = record["total"];
    const byType = record["byType"];
    if (typeof total !== "number" || !Number.isFinite(total)) {
      return null;
    }
    const byTypeRecord =
      byType !== null && typeof byType === "object"
        ? (byType as Record<string, unknown>)
        : {};
    const assignment = byTypeRecord["assignment"];
    const approval = byTypeRecord["approval"];
    return {
      total,
      assignment:
        typeof assignment === "number" && Number.isFinite(assignment)
          ? assignment
          : 0,
      approval:
        typeof approval === "number" && Number.isFinite(approval)
          ? approval
          : 0,
    };
  } catch {
    return null;
  }
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  const unreadCount = session ? await unreadNotifications() : 0;
  const myWorkCounts = session ? await fetchMyWorkCounts() : null;

  return (
    <html lang="vi">
      <body className="bg-white font-sans text-gray-900 antialiased">
        <Shell session={session} unreadCount={unreadCount} myWorkCounts={myWorkCounts}>
          {children}
        </Shell>
      </body>
    </html>
  );
}
