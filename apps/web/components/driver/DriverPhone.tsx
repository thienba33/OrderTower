// SPDX-License-Identifier: Apache-2.0

import type { ReactNode } from "react";

export type DriverTab = "orders" | "history" | "profile";

const TABS: { key: DriverTab; label: string }[] = [
  { key: "orders", label: "Đơn" },
  { key: "history", label: "Lịch sử" },
  { key: "profile", label: "Tôi" },
];

// Khung giao diện di động cho các màn Tài xế: đầy khung trên mobile và
// căn giữa dạng thẻ 400px trên desktop, thanh điều hướng dưới cao 48px+.
export function DriverPhone({
  activeTab,
  onTab,
  children,
}: {
  activeTab: DriverTab;
  onTab: (tab: DriverTab) => void;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-5.5rem)] w-full flex-col overflow-hidden rounded-lg border border-slate-200 bg-white md:min-h-[640px] md:max-w-[400px]">
      {children}
      <div className="mt-auto h-px shrink-0 bg-slate-200" />
      <nav
        className="flex h-14 shrink-0 items-stretch bg-white"
        aria-label="Điều hướng tài xế"
      >
        {TABS.map((item) => {
          const active = activeTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onTab(item.key)}
              aria-current={active ? "page" : undefined}
              className={`relative flex min-h-[48px] min-w-0 flex-1 items-center justify-center px-2 text-sm transition-colors ${
                active
                  ? "font-semibold text-primary"
                  : "font-medium text-slate-500 hover:text-slate-900"
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-primary"
                />
              )}
              {item.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
