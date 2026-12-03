// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  Bell,
  ClipboardCheck,
  FileText,
  Headset,
  PackageCheck,
} from "lucide-react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";

interface NotificationItem {
  id: number;
  title: string;
  createdAt: string;
  readAt: string | null;
  actionHref: string | null;
}

interface ApprovalItem {
  id: string;
  type: string;
  subjectId: string;
  reason: string;
  status: string;
  requestedBy: string;
  requestedAt: string;
}

interface AssignmentItem {
  id: string;
  orderId: string;
  kind: "telesale" | "warehouse";
  status: string;
}

interface TicketItem {
  id: string;
  orderId: string | null;
  customer: string;
  type: string;
  status: string;
}

interface FileItem {
  id: string;
  originalName: string;
  title: string | null;
  status: string;
  createdAt: string;
}

async function fetchJson<T>(path: string): Promise<T | null> {
  try {
    const response = await apiFetch(path);
    if (!response.ok) {
      return null;
    }
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function shortDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "-";
  }
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export default async function MyWorkPage() {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }
  if (!canAccessScreen("/workspace/my-work", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Việc của tôi" />;
  }

  const canApprove = canAccessScreen("/workspace/approvals", session.roles);
  const canCare = canAccessScreen("/customer-care", session.roles);

  const [notificationData, approvals, assignments, tickets, files] =
    await Promise.all([
      fetchJson<{ items: NotificationItem[]; unreadCount: number }>(
        "/notifications?unreadOnly=true&limit=5",
      ),
      canApprove
        ? fetchJson<ApprovalItem[]>("/approvals?status=pending")
        : Promise.resolve(null),
      fetchJson<AssignmentItem[]>(
        `/assignments?assignedTo=${encodeURIComponent(session.username)}`,
      ),
      canCare ? fetchJson<TicketItem[]>("/tickets") : Promise.resolve(null),
      fetchJson<FileItem[]>("/files?kind=document"),
    ]);

  const openAssignments = (assignments ?? []).filter(
    (item) => item.status === "Chờ xử lý" || item.status === "Đang xử lý",
  );
  const openTickets = (tickets ?? []).filter(
    (ticket) => ticket.status !== "Đã đóng",
  );
  const pendingApprovals = approvals ?? [];
  const documents = files ?? [];
  const unread = notificationData?.unreadCount ?? 0;

  const cards = [
    {
      key: "approvals",
      title: "Chờ tôi duyệt",
      value: pendingApprovals.length,
      href: "/workspace/approvals",
      icon: ClipboardCheck,
      description: "Yêu cầu phê duyệt đang chờ quyết định.",
      rows: pendingApprovals.slice(0, 5).map((item) => ({
        id: item.id,
        label: `${item.type} · ${item.subjectId}`,
        meta: shortDate(item.requestedAt),
      })),
    },
    {
      key: "assignments",
      title: "Việc được giao",
      value: openAssignments.length,
      href: "/orders",
      icon: PackageCheck,
      description: "Đơn đang chờ bạn gọi hoặc đóng gói.",
      rows: openAssignments.slice(0, 5).map((item) => ({
        id: item.id,
        label: `${item.orderId} · ${item.kind === "warehouse" ? "Kho" : "Telesale"}`,
        meta: item.status,
      })),
    },
    {
      key: "tickets",
      title: "Ticket đang mở",
      value: openTickets.length,
      href: "/customer-care",
      icon: Headset,
      description: "Ticket CSKH chưa đóng trong nhóm.",
      rows: openTickets.slice(0, 5).map((item) => ({
        id: item.id,
        label: `${item.id} · ${item.customer}`,
        meta: item.status,
      })),
    },
    {
      key: "notifications",
      title: "Thông báo chưa đọc",
      value: unread,
      href: "/workspace/notifications",
      icon: Bell,
      description: "Cảnh báo SLA và việc cần xử lý.",
      rows: (notificationData?.items ?? []).slice(0, 5).map((item) => ({
        id: String(item.id),
        label: item.title,
        meta: shortDate(item.createdAt),
      })),
    },
    {
      key: "documents",
      title: "Tài liệu e-Office",
      value: documents.length,
      href: "/workspace/documents",
      icon: FileText,
      description: "Tài liệu đã tải lên và trạng thái duyệt.",
      rows: documents.slice(0, 5).map((item) => ({
        id: item.id,
        label: item.title ?? item.originalName,
        meta: item.status,
      })),
    },
  ].filter((card) => card.key !== "tickets" || canCare);

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold text-gray-900">Việc của tôi</h1>
        <p className="mt-1 text-sm text-gray-600">
          Hợp nhất việc được giao, phê duyệt, thông báo, ticket và tài liệu
          trong một màn hình. Dữ liệu lấy từ API thật của Tier 1/OMS.
        </p>
      </header>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <section
              key={card.key}
              className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium text-gray-900">
                    <Icon size={16} className="text-red-700" aria-hidden="true" />
                    {card.title}
                  </div>
                  <p className="mt-1 text-xs leading-5 text-gray-500">
                    {card.description}
                  </p>
                </div>
                <span className="text-2xl font-semibold tabular-nums text-gray-900">
                  {card.value}
                </span>
              </div>

              <ul className="mt-4 flex-1 divide-y divide-slate-100">
                {card.rows.length === 0 ? (
                  <li className="py-2 text-xs text-gray-500">
                    Không có việc đang mở.
                  </li>
                ) : (
                  card.rows.map((row) => (
                    <li
                      key={row.id}
                      className="flex items-center justify-between gap-3 py-2"
                    >
                      <span className="min-w-0 truncate text-xs text-gray-700">
                        {row.label}
                      </span>
                      <span className="shrink-0 text-[11px] text-gray-500">
                        {row.meta}
                      </span>
                    </li>
                  ))
                )}
              </ul>

              <Link
                href={card.href}
                className="mt-3 flex items-center gap-1 text-xs font-medium text-red-700 hover:underline"
              >
                Mở <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </section>
          );
        })}
      </div>
    </div>
  );
}
