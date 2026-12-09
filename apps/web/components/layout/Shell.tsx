"use client";

// SPDX-License-Identifier: Apache-2.0
import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Sidebar, type MyWorkCounts } from "./Sidebar";
import { Header } from "./Header";
import { AssistantWidget } from "@/components/assistant/AssistantWidget";
import { canAccessScreen } from "@/lib/roles";
import type { Session } from "@/lib/auth";

const COLLAPSED_KEY = "ot-sidebar-collapsed";

export function Shell({
  children,
  myWorkCounts,
  session,
  unreadCount = 0,
}: {
  children: ReactNode;
  myWorkCounts?: MyWorkCounts | null;
  session?: Session | null;
  unreadCount?: number;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  // Vai có trợ lý AI cần chừa chỗ cuối trang để nút nổi không che dòng
  // cuối của bảng khi cuộn hết.
  const showAssistant =
    process.env.NEXT_PUBLIC_OMS_ONLY !== "1" &&
    session != null &&
    canAccessScreen("/workspace/assistant", session.roles);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(COLLAPSED_KEY) === "1");
    } catch {
      // Lưu trữ cục bộ không khả dụng thì giữ sidebar mở rộng.
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        // Bỏ qua lỗi ghi.
      }
      return next;
    });
  };

  // Màn Tài xế là app mobile toàn màn hình: không sidebar, không header,
  // không khung web (quyết 02/12/2026). Các màn khác giữ nguyên.
  const pathname = usePathname() ?? "";
  const isDriverApp = pathname === "/driver" || pathname.startsWith("/driver/");
  if (isDriverApp) {
    return <>{children}</>;
  }

  return (
    <div className="flex min-h-screen">
      <Sidebar
        collapsed={collapsed}
        myWorkCounts={myWorkCounts}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        session={session}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          onMenuClick={() => setSidebarOpen(true)}
          onCollapseClick={toggleCollapsed}
          session={session}
          unreadCount={unreadCount}
        />
        <main
          className={
            showAssistant
              ? "p-4 pb-24 md:p-6 md:pb-24"
              : "p-4 md:p-6"
          }
        >
          {children}
        </main>
      </div>
      {process.env.NEXT_PUBLIC_OMS_ONLY !== "1" ? (
        <AssistantWidget session={session} />
      ) : null}
    </div>
  );
}
