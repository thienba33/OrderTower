"use client";

// SPDX-License-Identifier: Apache-2.0
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, ChevronDown, LogOut, Menu, PanelLeft, Plus } from "lucide-react";
import { SearchInput } from "@/components/ui/SearchInput";
import type { Session } from "@/lib/auth";

export function Header({
  onMenuClick,
  onCollapseClick,
  session,
  unreadCount = 0,
}: {
  onMenuClick: () => void;
  onCollapseClick?: () => void;
  session?: Session | null;
  unreadCount?: number;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Nút Tạo đơn ở topbar: cùng quyền được tạo đơn như nút trong màn
  // Đơn hàng, bấm thì sang màn Đơn hàng và tự mở hộp thoại tạo đơn.
  const canCreate =
    session !== undefined &&
    session !== null &&
    session.roles.some((role) =>
      [
        "Quản trị viên",
        "Quản lý",
        "Điều phối viên",
        "Nhân viên chăm sóc khách hàng",
      ].includes(role),
    );

  // Tìm trên header: bấm Enter thì sang màn Đơn hàng với từ khóa đã lọc.
  // Từ khóa rỗng thì sang màn Đơn hàng không lọc.
  const submitSearch = (value: string) => {
    const keyword = value.trim();
    router.push(
      keyword === "" ? "/orders" : `/orders?q=${encodeURIComponent(keyword)}`,
    );
  };

  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4 md:px-5">
      <button
        type="button"
        onClick={onMenuClick}
        aria-label="Mở menu"
        className="rounded-md p-2 hover:bg-slate-100 md:hidden"
      >
        <Menu size={20} />
      </button>
      {onCollapseClick ? (
        <button
          type="button"
          onClick={onCollapseClick}
          aria-label="Thu gọn sidebar"
          className="hidden rounded-md p-2 hover:bg-slate-100 md:block"
        >
          <PanelLeft size={20} />
        </button>
      ) : null}
      <div className="flex-1" />
      <div className="hidden w-[288px] shrink-0 md:block">
        <SearchInput
          value={query}
          onChange={setQuery}
          onSubmit={submitSearch}
          placeholder="Tìm mã đơn, khách hàng"
          ariaLabel="Tìm mã đơn, khách hàng"
        />
      </div>
      {canCreate ? (
        <Link
          href="/orders?create=1"
          className="flex h-9 shrink-0 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-white hover:bg-slate-800"
        >
          <Plus size={16} aria-hidden="true" />
          <span className="hidden sm:inline">Tạo đơn</span>
        </Link>
      ) : null}
      {session ? (
        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/workspace/my-work"
            aria-label={
              unreadCount > 0
                ? `Thông báo, ${unreadCount} chưa đọc`
                : "Thông báo"
            }
            className="relative flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
          >
            <Bell size={18} />
            {unreadCount > 0 ? (
              <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white tabular-nums">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            ) : null}
          </Link>
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label={`Tài khoản ${session.username}`}
              className="flex h-10 items-center gap-2 rounded-lg border border-transparent px-1.5 py-1 text-left transition-colors hover:border-slate-200 hover:bg-slate-50"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-white">
                {session.username.charAt(0).toUpperCase()}
              </span>
              <span className="hidden min-w-0 max-w-[140px] sm:block">
                <span className="block truncate text-sm font-medium leading-tight text-slate-900">
                  {session.username}
                </span>
                {session.roles.length > 0 ? (
                  <span className="block truncate text-[11px] leading-tight text-slate-500">
                    {session.roles[0]}
                  </span>
                ) : null}
              </span>
              <ChevronDown
                size={14}
                aria-hidden="true"
                className={`shrink-0 text-slate-400 transition-transform ${
                  menuOpen ? "rotate-180" : ""
                }`}
              />
            </button>
            {menuOpen ? (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-56 rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg"
              >
                <div className="px-2.5 py-2">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {session.username}
                  </p>
                  {session.roles.length > 0 ? (
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {session.roles.join(", ")}
                    </p>
                  ) : null}
                </div>
                <div className="my-1 h-px bg-slate-100" />
                <a
                  href="/api/auth/logout"
                  role="menuitem"
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
                >
                  <LogOut size={15} aria-hidden="true" className="text-slate-500" />
                  Đăng xuất
                </a>
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <a
          href="/api/auth/login"
          className="flex h-9 shrink-0 items-center rounded-md bg-primary px-3.5 text-sm font-medium text-white hover:bg-slate-800"
        >
          Đăng nhập
        </a>
      )}
    </header>
  );
}
