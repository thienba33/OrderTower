"use client";

// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGrid } from "lucide-react";
import { WORKSPACE_SPACES } from "./workspace-spaces";

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

// Thanh điều hướng Tầng 2 hai cấp: 5 tab nhóm luôn hiện, tab con chỉ hiện
// khi đang ở trong nhóm. Thay cho thanh 19 tab dàn ngang trước đây.
export function WorkspaceSpaceNav({
  allowedHrefs,
}: {
  /** null = chưa đăng nhập, hiện toàn bộ. */
  allowedHrefs: string[] | null;
}) {
  const pathname = usePathname();
  const isAllowed = (href: string): boolean =>
    allowedHrefs === null || allowedHrefs.includes(href);

  const spaces = WORKSPACE_SPACES.map((space) => ({
    ...space,
    items: space.items.filter((item) => isAllowed(item.href)),
  })).filter((space) => space.items.length > 0);

  const activeSpace = spaces.find((space) =>
    space.items.some((item) => isActive(pathname, item.href)),
  );
  const overviewAllowed = isAllowed("/workspace");
  const overviewActive = pathname === "/workspace";

  return (
    <nav
      aria-label="Không gian năng lực số H-P-D-I"
      className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="flex items-center gap-1 overflow-x-auto p-1.5">
        {overviewAllowed ? (
          <Link
            href="/workspace"
            aria-current={overviewActive ? "page" : undefined}
            className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1 ${
              overviewActive
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <LayoutGrid size={15} />
            <span>Tổng quan</span>
          </Link>
        ) : null}

        {overviewAllowed ? (
          <span
            aria-hidden="true"
            className="mx-1 h-5 w-px shrink-0 bg-slate-200"
          />
        ) : null}

        {spaces.map((space) => {
          const active = activeSpace?.code === space.code;
          return (
            <Link
              key={space.code}
              href={space.items[0].href}
              aria-current={active ? "true" : undefined}
              title={space.description}
              className={`flex shrink-0 items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1 ${
                active
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <span
                className={`inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-semibold ${
                  active ? "bg-white/15 text-white" : space.badgeClass
                }`}
              >
                {space.code}
              </span>
              <span>{space.label}</span>
            </Link>
          );
        })}

        <span className="ml-auto hidden shrink-0 pr-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400 xl:block">
          Tầng 2 · H-P-D-I
        </span>
      </div>

      {activeSpace ? (
        <div className="flex items-center gap-1 overflow-x-auto border-t border-slate-100 bg-slate-50/70 px-1.5 py-1.5">
          {activeSpace.items.map((item) => {
            const active = isActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1 ${
                  active
                    ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200"
                    : "text-slate-500 hover:bg-white hover:text-slate-900"
                }`}
              >
                <Icon size={13} />
                {item.label}
              </Link>
            );
          })}
        </div>
      ) : null}
    </nav>
  );
}
