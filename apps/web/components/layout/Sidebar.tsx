"use client";

// SPDX-License-Identifier: Apache-2.0
import { useEffect, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import {
  MY_WORK_ICONS,
  visibleNavSections,
  visibleNavTop,
  type NavLeaf,
  type NavSection,
} from "./navigation";
import { allowedScreens } from "@/lib/roles";
import type { Session } from "@/lib/auth";

// Số việc đang chờ của tài khoản đang đăng nhập, lấy từ GET /my-work
// ở layout. null khi chưa tải được: khối vẫn hiện, chỉ không hiện số.
export type MyWorkCounts = {
  total: number;
  assignment: number;
  approval: number;
};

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
  if (items.length === 0) {
    return null;
  }
  return { ...section, items };
}

// Một kiểu dòng duy nhất cho mọi mục nav: cao 40px, icon outline 19px,
// chữ 14px. Mục đang mở nền đỏ nhạt, chữ đỏ đậm, vạch đỏ 3px ở mép trái.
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
            ? "flex h-10 items-center justify-center rounded-[10px] bg-[#FEF2F2] text-sm font-semibold text-[#B91C1C] shadow-[inset_3px_0_0_#EF4444]"
            : "flex h-10 items-center justify-center rounded-[10px] text-sm font-medium text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
          : active
            ? "flex h-10 items-center gap-2.5 rounded-[10px] bg-[#FEF2F2] px-2.5 text-sm font-semibold text-[#B91C1C] shadow-[inset_3px_0_0_#EF4444]"
            : "flex h-10 items-center gap-2.5 rounded-[10px] px-2.5 text-sm font-medium text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
      }
    >
      <Icon size={19} strokeWidth={1.8} className="shrink-0" />
      {collapsed ? null : (
        <>
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          {item.badge ? (
            <span
              className={
                active
                  ? "flex h-5 min-w-[22px] items-center justify-center rounded-full bg-[#EF4444] px-1 text-[11.5px] font-bold text-white"
                  : "flex h-5 min-w-[22px] items-center justify-center rounded-full bg-[#E2E8F0] px-1 text-[11.5px] font-bold text-[#64748B]"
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

// Khối "Việc của tôi" ở đầu sidebar: tiêu đề + số việc đang chờ (thật,
// từ /my-work) và 2 dòng con dẫn tới đúng loại việc. Dòng "Ca làm hôm nay"
// của mockup không có trang thật nên không đưa vào.
function MyWorkBlock({
  counts,
  collapsed,
  initial,
  onNavigate,
  topItem,
}: {
  counts: MyWorkCounts | null;
  collapsed?: boolean;
  initial: string | null;
  onNavigate?: () => void;
  topItem: NavLeaf;
}) {
  const pathname = usePathname();
  const OverviewIcon = MY_WORK_ICONS.overview;
  const AssignmentIcon = MY_WORK_ICONS.assignment;
  const ApprovalIcon = MY_WORK_ICONS.approval;
  const myWorkActive = pathname === "/workspace/my-work";
  const overviewActive = isNavActive(pathname, topItem.href);

  if (collapsed) {
    return (
      <Link
        href="/workspace/my-work"
        onClick={onNavigate}
        aria-current={myWorkActive ? "page" : undefined}
        title="Việc của tôi"
        className={
          myWorkActive
            ? "flex h-10 items-center justify-center rounded-[10px] bg-[#FEF2F2] text-sm font-semibold text-[#B91C1C] shadow-[inset_3px_0_0_#EF4444]"
            : "flex h-10 items-center justify-center rounded-[10px] text-sm font-medium text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
        }
      >
        <AssignmentIcon size={19} strokeWidth={1.8} className="shrink-0" />
      </Link>
    );
  }

  const subRowClass = (active: boolean) =>
    active
      ? "flex h-10 items-center gap-2.5 rounded-[10px] bg-[#FEF2F2] px-2.5 text-sm font-semibold text-[#B91C1C] shadow-[inset_3px_0_0_#EF4444]"
      : "flex h-10 items-center gap-2.5 rounded-[10px] px-2.5 text-sm font-medium text-[#64748B] hover:bg-white hover:text-[#0F172A]";
  const countPill = (count: number, hot: boolean) => (
    <span
      className={
        hot
          ? "flex h-5 min-w-[22px] items-center justify-center rounded-full bg-[#EF4444] px-1 text-[11.5px] font-bold text-white"
          : "flex h-5 min-w-[22px] items-center justify-center rounded-full bg-[#E2E8F0] px-1 text-[11.5px] font-bold text-[#64748B]"
      }
    >
      {count}
    </span>
  );

  return (
    <div className="rounded-2xl border border-[#E2E8F0] bg-[#F1F5F9] p-2">
      <Link
        href="/workspace/my-work"
        onClick={onNavigate}
        aria-current={myWorkActive ? "page" : undefined}
        className={`flex items-center gap-2.5 rounded-[10px] px-1.5 py-1 ${
          myWorkActive ? "bg-[#FEF2F2]" : ""
        }`}
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0F172A] text-[13px] font-bold text-white">
          {initial ?? "—"}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-bold text-slate-900">
            Việc của tôi
          </span>
          {counts !== null && (
            <span className="block truncate text-xs text-slate-500">
              {counts.total > 0
                ? `${counts.total} việc đang chờ xử lý`
                : "Không có việc đang chờ"}
            </span>
          )}
        </span>
        {counts !== null && counts.total > 0
          ? countPill(counts.total, true)
          : null}
      </Link>
      <div className="mt-1 flex flex-col gap-0.5">
        <Link
          href={topItem.href}
          onClick={onNavigate}
          aria-current={overviewActive ? "page" : undefined}
          className={subRowClass(overviewActive)}
        >
          <OverviewIcon size={19} strokeWidth={1.8} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate">{topItem.label}</span>
        </Link>
        {counts !== null && counts.assignment > 0 && (
          <Link
            href="/workspace/my-work?type=assignment"
            onClick={onNavigate}
            className={subRowClass(false)}
          >
            <AssignmentIcon size={19} strokeWidth={1.8} className="shrink-0" />
            <span className="min-w-0 flex-1 truncate">Đơn cần xử lý</span>
            {countPill(counts.assignment, false)}
          </Link>
        )}
        {counts !== null && counts.approval > 0 && (
          <Link
            href="/workspace/my-work?type=approval"
            onClick={onNavigate}
            className={subRowClass(false)}
          >
            <ApprovalIcon size={19} strokeWidth={1.8} className="shrink-0" />
            <span className="min-w-0 flex-1 truncate">Chờ tôi duyệt</span>
            {countPill(counts.approval, false)}
          </Link>
        )}
      </div>
    </div>
  );
}

function SidebarBody({
  collapsed,
  headerAction,
  myWorkCounts,
  onNavigate,
  session,
}: {
  collapsed?: boolean;
  headerAction?: ReactNode;
  myWorkCounts?: MyWorkCounts | null;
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
  const topItem = visibleNavTop();
  const showTop = isVisible(topItem.href);
  // Khối "Việc của tôi" chỉ hiện khi vai được xem màn đó; bản build
  // oms-only không có màn workspace nên không hiện khối, giữ lại dòng
  // "Tổng quan" rời như trước.
  const showMyWorkBlock =
    process.env.NEXT_PUBLIC_OMS_ONLY !== "1" &&
    isVisible("/workspace/my-work");
  const initial =
    session && session.username.length > 0
      ? session.username.charAt(0).toUpperCase()
      : null;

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
        <div className="flex flex-col gap-4">
          {showMyWorkBlock ? (
            <MyWorkBlock
              counts={myWorkCounts ?? null}
              collapsed={collapsed}
              initial={initial}
              onNavigate={onNavigate}
              topItem={topItem}
            />
          ) : showTop ? (
            <NavRow item={topItem} collapsed={collapsed} onNavigate={onNavigate} />
          ) : null}
          {visibleSections.map((section) => (
            <div key={section.id}>
              {collapsed ? null : (
                <p className="px-2.5 pb-1.5 pt-2 text-xs font-semibold text-[#94A3B8]">
                  {section.label}
                </p>
              )}
              <ul className="space-y-1">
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
            </div>
          ))}
        </div>
      </nav>

      {collapsed || !session ? null : (
        <div className="shrink-0 border-t border-[#E2E8F0] px-3 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0F172A] text-[13px] font-bold text-white">
              {initial ?? "—"}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold text-slate-900">
                {session.username}
              </span>
              <span className="block truncate text-xs text-slate-500">
                {session.roles[0] ?? ""}
              </span>
            </span>
          </div>
        </div>
      )}
    </>
  );
}

export function Sidebar({
  collapsed = false,
  myWorkCounts,
  open,
  onClose,
  session,
}: {
  collapsed?: boolean;
  myWorkCounts?: MyWorkCounts | null;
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
          collapsed ? "w-16" : "w-[258px]"
        }`}
      >
        <SidebarBody
          collapsed={collapsed}
          myWorkCounts={myWorkCounts}
          session={session}
        />
      </aside>
      {open && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="Đóng menu"
            onClick={onClose}
            className="absolute inset-0 h-full w-full bg-black/50"
          />
          <aside className="absolute inset-y-0 left-0 flex h-full w-[276px] max-w-[86vw] flex-col bg-white">
            <SidebarBody
              myWorkCounts={myWorkCounts}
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
