// SPDX-License-Identifier: Apache-2.0
import type { ReactNode } from "react";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";

const WORKSPACE_NAV = [
  { href: "/workspace", label: "Tổng quan" },
  { href: "/workspace/my-work", label: "[H] Việc của tôi" },
  { href: "/workspace/notifications", label: "[H] Thông báo" },
  { href: "/workspace/drive", label: "[H] Drive" },
  { href: "/workspace/wiki", label: "[H] Wiki" },
  { href: "/workspace/calendar", label: "[H] Lịch" },
  { href: "/workspace/documents", label: "[P] Tài liệu" },
  { href: "/workspace/approvals", label: "[P] Phê duyệt" },
  { href: "/workspace/processes", label: "[P] Quy trình" },
  { href: "/workspace/kanban", label: "[P] Kanban" },
  { href: "/workspace/forms", label: "[P] Form" },
  { href: "/workspace/assistant", label: "[I] Trợ lý AI" },
  { href: "/workspace/search", label: "[I] Tìm kiếm" },
  { href: "/workspace/agents", label: "[I] Agent" },
  { href: "/workspace/ocr", label: "[I] OCR" },
  { href: "/workspace/analytics", label: "[D] Phân tích" },
  { href: "/workspace/catalog", label: "[D] Catalog/Chất lượng" },
  { href: "/workspace/cold-data", label: "[D] Dữ liệu lạnh" },
  { href: "/workspace/map", label: "[D] Bản đồ" },
];

// Khung điều hướng riêng của Tier 2, tách khỏi menu nghiệp vụ OMS.
export default async function WorkspaceLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await getSession();
  const links = session
    ? WORKSPACE_NAV.filter((link) =>
        canAccessScreen(link.href, session.roles),
      )
    : WORKSPACE_NAV;

  return (
    <div className="flex flex-col gap-4">
      <nav
        aria-label="Không gian năng lực số"
        className="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-white p-1.5"
      >
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            {link.label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
