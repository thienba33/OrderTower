"use client";

// SPDX-License-Identifier: Apache-2.0
import { useEffect, useState, type ReactNode } from "react";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import type { Session } from "@/lib/auth";

const COLLAPSED_KEY = "ot-sidebar-collapsed";

export function Shell({
  children,
  session,
  unreadCount = 0,
}: {
  children: ReactNode;
  session?: Session | null;
  unreadCount?: number;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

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

  return (
    <div className="flex min-h-screen">
      <Sidebar
        collapsed={collapsed}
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
        <main className="p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
