"use client";

// SPDX-License-Identifier: Apache-2.0
import { useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, X } from "lucide-react";
import {
  visibleNavSections,
  visibleNavTop,
  type NavLeaf,
  type NavSection,
} from "./navigation";
import { allowedScreens } from "@/lib/roles";
import type { Session } from "@/lib/auth";

function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function navItemStartsWith(
  sections: NavSection[],
  prefix: string,
  pathname: string,
): boolean {
  for (const section of sections) {
    for (const item of section.items) {
      if (
        item.href !== prefix &&
        item.href.startsWith(`${prefix}/`) &&
        (pathname === item.href || pathname.startsWith(`${item.href}/`))
      ) {
        return true;
      }
    }
    if (
      section.children &&
      navItemStartsWith(section.children, prefix, pathname)
    ) {
      return true;
    }
  }
  return false;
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
  return !navItemStartsWith(visibleNavSections(), href, pathname);
}

function filterSection(
  section: NavSection,
  isVisible: (href: string) => boolean,
): NavSection | null {
  const items = section.items.filter((item) => isVisible(item.href));
  const children = (section.children ?? [])
    .map((child) => filterSection(child, isVisible))
    .filter((child): child is NavSection => child !== null);
  if (items.length === 0 && children.length === 0) {
    return null;
  }
  return { ...section, items, children };
}

function sectionContainsPath(
  section: NavSection,
  pathname: string,
): boolean {
  return (
    section.items.some((item) => isActivePath(pathname, item.href)) ||
    (section.children ?? []).some((child) =>
      sectionContainsPath(child, pathname),
    )
  );
}

function findActivePath(
  sections: NavSection[],
  pathname: string,
): string[] {
  for (const section of sections) {
    if (!sectionContainsPath(section, pathname)) {
      continue;
    }
    const childPath = section.children
      ? findActivePath(section.children, pathname)
      : [];
    return [section.label, ...childPath];
  }
  return [];
}

function defaultOpenState(
  sections: NavSection[],
  activePath: string[],
  depth = 0,
): Record<string, boolean> {
  const state: Record<string, boolean> = {};
  for (const section of sections) {
    const isActive = activePath.includes(section.label);
    // Folder Tier 2 mở sẵn để thấy H/P/D/I; các nhóm khác đóng sẵn.
    state[section.label] =
      (depth === 0 && (section.children?.length ?? 0) > 0) || isActive;
    if (section.children) {
      Object.assign(
        state,
        defaultOpenState(section.children, activePath, depth + 1),
      );
    }
  }
  return state;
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
  const visibleSections = visibleNavSections()
    .map((section) => filterSection(section, isVisible))
    .filter((section): section is NavSection => section !== null);
  const pathname = usePathname();
  const topItem = visibleNavTop();
  const showTop = isVisible(topItem.href);
  const activePath = findActivePath(visibleSections, pathname);
  const activePathKey = activePath.join("|");
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(
    () => defaultOpenState(visibleSections, activePath),
  );

  // Điều hướng sang màn khác thì mở nhóm chứa màn đó; không đóng các nhóm
  // người dùng đang mở.
  useEffect(() => {
    if (activePathKey === "") {
      return;
    }
    const labels = activePathKey.split("|");
    setOpenSections((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const label of labels) {
        if (!next[label]) {
          next[label] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [activePathKey]);

  const toggleSection = (label: string): void => {
    setOpenSections((prev) => ({
      ...prev,
      [label]: !(prev[label] ?? false),
    }));
  };

  const renderSection = (section: NavSection, depth: number): ReactNode => {
    const open = collapsed || (openSections[section.label] ?? false);
    const Icon = section.icon;
    const headerPadding = depth === 0 ? "px-3" : "pl-6 pr-3";
    const itemsPadding =
      depth === 0
        ? section.children
          ? "pl-6"
          : "pl-3"
        : "pl-9";

    return (
      <li key={section.label} className="space-y-1">
        {collapsed ? null : (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => toggleSection(section.label)}
            className={`flex h-9 w-full items-center justify-between gap-2 rounded-md ${headerPadding} text-left text-[13px] font-medium transition-colors hover:bg-slate-100 ${
              open ? "text-slate-900" : "text-slate-600"
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              {Icon ? (
                <Icon size={15} className="shrink-0 text-slate-500" />
              ) : null}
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
        {open ? (
          <>
            {section.items.length > 0 ? (
              <ul className={`space-y-1 ${collapsed ? "" : itemsPadding}`}>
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
            ) : null}
            {section.children && section.children.length > 0 ? (
              <ul className="space-y-1">
                {section.children.map((child) =>
                  renderSection(child, depth + 1),
                )}
              </ul>
            ) : null}
          </>
        ) : null}
      </li>
    );
  };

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
              <NavRow
                item={topItem}
                collapsed={collapsed}
                onNavigate={onNavigate}
              />
            </li>
          ) : null}
          {visibleSections.map((section) => renderSection(section, 0))}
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
          collapsed ? "w-16" : "w-80"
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
          <aside className="absolute inset-y-0 left-0 flex h-full w-80 flex-col bg-white">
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
