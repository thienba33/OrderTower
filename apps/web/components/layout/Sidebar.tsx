"use client";

// SPDX-License-Identifier: Apache-2.0
import { useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, X } from "lucide-react";
import { visibleNavSections, visibleNavTop, type NavLeaf } from "./navigation";
import { allowedScreens } from "@/lib/roles";
import type { Session } from "@/lib/auth";

function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function isNavActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  if (pathname === href) {
    return true;
  }
  if (!pathname.startsWith(`${href}/`)) {
    return false;
  }
  // Tránh highlight nhầm mục cha (vd /admin) khi đang ở mục con riêng (/admin/automation).
  return !visibleNavSections().some((section) =>
    section.items.some(
      (other) =>
        other.href !== href &&
        other.href.startsWith(`${href}/`) &&
        (pathname === other.href || pathname.startsWith(`${other.href}/`)),
    ),
  );
}

function NavRow({
  item,
  collapsed,
  onNavigate,
}: {
  item: NavLeaf;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const active = isNavActive(pathname, item.href);
  const Icon = item.icon;

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      title={collapsed ? item.label : undefined}
      className={
        collapsed
          ? active
            ? "flex h-10 items-center justify-center rounded-md bg-primary text-sm font-medium text-white"
            : "flex h-10 items-center justify-center rounded-md text-sm font-medium text-slate-700 hover:bg-slate-100"
          : active
            ? "flex h-10 items-center gap-3 rounded-md bg-primary px-3 text-sm font-medium text-white"
            : "flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium text-slate-700 hover:bg-slate-100"
      }
    >
      <Icon size={18} className="shrink-0" />
      {collapsed ? null : (
        <>
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          {item.badge ? (
            <span
              className={
                active
                  ? "flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-white px-1 text-[11px] font-medium text-slate-900"
                  : "flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-destructive px-1 text-[11px] font-medium text-white"
              }
            >
              {item.badge}
            </span>
          ) : null}
        </>
      )}
    </Link>
  );
}

function SidebarBody({
  collapsed,
  headerAction,
  onNavigate,
  session,
}: {
  collapsed?: boolean;
  headerAction?: ReactNode;
  onNavigate?: () => void;
  session?: Session | null;
}) {
  // Chưa đăng nhập thì giữ nguyên toàn bộ menu như trước; đã đăng nhập
  // thì chỉ hiện màn trong bản đồ vai của (các) vai đang đăng nhập.
  const allowed = session ? allowedScreens(session.roles) : null;
  const isVisible = (href: string): boolean =>
    allowed === null || allowed.includes(href);
  const visibleSections = visibleNavSections().map((section) => ({
    ...section,
    items: section.items.filter((item) => isVisible(item.href)),
  })).filter((section) => section.items.length > 0);
  const workspaceOnly = process.env.NEXT_PUBLIC_WORKSPACE_ONLY === '1';
  const pathname = usePathname();
  const topItem = visibleNavTop();
  const showTop = isVisible(topItem.href);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(visibleSections.map((section) => [section.label, true])),
  );

  return (
    <>
      <div
        className={
          collapsed
            ? "flex h-14 shrink-0 items-center justify-center border-b px-2"
            : "flex h-14 shrink-0 items-center gap-2.5 border-b px-3"
        }
      >
        {collapsed ? (
          <Image
            src="/ordertower_favicon.png"
            alt="OrderTower"
            width={32}
            height={32}
            className="h-8 w-8 shrink-0 object-contain"
          />
        ) : (
          <div className="min-w-0 flex-1">
            <Image
              src="/ordertower_logo.png"
              alt="OrderTower"
              width={200}
              height={28}
              className="h-7 w-auto max-w-full object-contain object-left"
            />
          </div>
        )}
        {headerAction}
      </div>

      <nav className={`flex-1 overflow-y-auto px-3 py-4 ${collapsed ? "px-2" : ""}`}>
        <ul className="space-y-1">
          {showTop ? (
            <li>
              <NavRow item={topItem} collapsed={collapsed} onNavigate={onNavigate} />
            </li>
          ) : null}
          {workspaceOnly
            ? visibleSections.map((section) => {
                const first = section.items[0];
                const active = section.items.some((item) =>
                  isActivePath(pathname, item.href),
                );
                const label = section.label.replace(
                  /^Tier 2 — [HPDI] · /,
                  '',
                );
                return (
                  <li key={section.label}>
                    <Link
                      href={first.href}
                      onClick={onNavigate}
                      aria-current={active ? "true" : undefined}
                      title={collapsed ? label : undefined}
                      className={
                        collapsed
                          ? active
                            ? "flex h-10 items-center justify-center rounded-md bg-primary text-sm font-medium text-white"
                            : "flex h-10 items-center justify-center rounded-md text-sm font-medium text-slate-700 hover:bg-slate-100"
                          : active
                            ? "flex h-10 items-center gap-3 rounded-md bg-primary px-3 text-sm font-medium text-white"
                            : "flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium text-slate-700 hover:bg-slate-100"
                      }
                    >
                      <span
                        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[10px] font-semibold ${
                          active
                            ? "bg-white/15 text-white"
                            : section.badgeClass ??
                              "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {section.code ?? label.charAt(0)}
                      </span>
                      {collapsed ? null : (
                        <span className="min-w-0 flex-1 truncate">{label}</span>
                      )}
                    </Link>
                  </li>
                );
              })
            : visibleSections.map((section) => {
                const open = openSections[section.label] ?? true;
                return (
                  <li key={section.label} className="space-y-1">
                    {collapsed ? null : (
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() =>
                          setOpenSections((prev) => ({
                            ...prev,
                            [section.label]: !open,
                          }))
                        }
                        className={`flex h-9 w-full items-center justify-between gap-2 rounded-md px-3 text-left text-[13px] font-medium transition-colors hover:bg-slate-100 ${
                          open ? "text-slate-900" : "text-slate-600"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          {section.accentClass ? (
                            <span
                              aria-hidden="true"
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${section.accentClass}`}
                            />
                          ) : null}
                          <span className="truncate">{section.label}</span>
                        </span>
                        <ChevronDown
                          size={14}
                          className={`shrink-0 transition-transform ${open ? "" : "-rotate-90"}`}
                        />
                      </button>
                    )}
                    {open && (
                      <ul className={`space-y-1 ${collapsed ? "" : "pl-3"}`}>
                        {section.items.map((item) => (
                          <li key={item.href}>
                            <NavRow
                              item={item}
                              collapsed={collapsed}
                              onNavigate={onNavigate}
                            />
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
        </ul>
      </nav>

      {collapsed ? null : (
        <div className="shrink-0 border-t px-3 py-3">
          <p className="text-[11px] leading-relaxed text-slate-500">
            OrderTower · v0.2.0
          </p>
        </div>
      )}
    </>
  );
}

export function Sidebar({
  collapsed = false,
  open,
  onClose,
  session,
}: {
  collapsed?: boolean;
  open: boolean;
  onClose: () => void;
  session?: Session | null;
}) {
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  return (
    <>
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r bg-white md:flex ${
          collapsed ? "w-16" : "w-60"
        }`}
      >
        <SidebarBody collapsed={collapsed} session={session} />
      </aside>
      {open && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="Đóng menu"
            onClick={onClose}
            className="absolute inset-0 h-full w-full bg-black/50"
          />
          <aside className="absolute inset-y-0 left-0 flex h-full w-60 flex-col bg-white">
            <SidebarBody
              session={session}
              onNavigate={onClose}
              headerAction={
                <button
                  type="button"
                  aria-label="Đóng menu"
                  onClick={onClose}
                  className="rounded-md p-2 hover:bg-slate-100"
                >
                  <X size={20} />
                </button>
              }
            />
          </aside>
        </div>
      )}
    </>
  );
}
