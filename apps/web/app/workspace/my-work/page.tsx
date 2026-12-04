// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckSquare,
  Clock,
  Headset,
  ListChecks,
  PackageCheck,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";
import NotificationsSection from "./notifications-section";
import type { ApiNotificationList } from "../notifications/notification-types";

type MyWorkItemType =
  | "workflow-task"
  | "approval"
  | "ticket"
  | "assignment"
  | "bi-recommendation"
  | "shipment";

type MyWorkPriority = "overdue" | "due-soon" | "normal";

interface ApiMyWorkItem {
  type: MyWorkItemType;
  title: string;
  entityId: string;
  status: string;
  priority: MyWorkPriority;
  dueAt: string | null;
  actionLabel: string;
  actionHref: string;
}

interface ApiMyWorkResponse {
  items: ApiMyWorkItem[];
  counts: {
    total: number;
    overdue: number;
    dueSoon: number;
    byType: Record<MyWorkItemType, number>;
  };
}

const TYPE_LABELS: Record<MyWorkItemType, string> = {
  "workflow-task": "Quy trình",
  approval: "Phê duyệt",
  ticket: "Ticket",
  assignment: "Phân công",
  "bi-recommendation": "BI",
  shipment: "Chuyến giao",
};

const TYPE_ICONS: Record<MyWorkItemType, LucideIcon> = {
  "workflow-task": ListChecks,
  approval: CheckSquare,
  ticket: Headset,
  assignment: PackageCheck,
  "bi-recommendation": BarChart3,
  shipment: Truck,
};

const PRIORITY_LABELS: Record<MyWorkPriority, string> = {
  overdue: "Quá hạn",
  "due-soon": "Sắp hạn",
  normal: "Bình thường",
};

const PRIORITY_CLASSES: Record<MyWorkPriority, string> = {
  overdue: "bg-red-50 text-red-700 ring-red-200",
  "due-soon": "bg-amber-50 text-amber-700 ring-amber-200",
  normal: "bg-slate-50 text-slate-600 ring-slate-200",
};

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

function isType(value: string | undefined): value is MyWorkItemType {
  return value !== undefined && value in TYPE_LABELS;
}

async function fetchMyWork(): Promise<ApiMyWorkResponse | null> {
  try {
    const response = await apiFetch("/my-work");
    if (!response.ok) {
      return null;
    }
    return (await response.json()) as ApiMyWorkResponse;
  } catch {
    return null;
  }
}

async function fetchUnreadNotifications(): Promise<ApiNotificationList | null> {
  try {
    const response = await apiFetch("/notifications?limit=100");
    if (!response.ok) {
      return null;
    }
    return (await response.json()) as ApiNotificationList;
  } catch {
    return null;
  }
}

export default async function MyWorkPage({
  searchParams,
}: {
  searchParams?: { type?: string | string[] };
}) {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }
  if (!canAccessScreen("/workspace/my-work", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Việc của tôi" />;
  }

  const data = await fetchMyWork();
  if (data === null) {
    return (
      <section className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        Không tải được danh sách việc. Thử tải lại trang.
      </section>
    );
  }

  const notifications = await fetchUnreadNotifications();
  const unreadNotifications =
    notifications?.items.filter((item) => item.readAt === null) ?? [];

  const requestedType =
    typeof searchParams?.type === "string" ? searchParams.type : undefined;
  const selectedType = isType(requestedType) ? requestedType : null;
  const items = selectedType
    ? data.items.filter((item) => item.type === selectedType)
    : data.items;

  const filterTypes: Array<{ type: MyWorkItemType | null; label: string; count: number }> = [
    { type: null, label: "Tất cả", count: data.counts.total },
    ...(Object.keys(TYPE_LABELS) as MyWorkItemType[]).map((type) => ({
      type,
      label: TYPE_LABELS[type],
      count: data.counts.byType[type],
    })),
  ];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-semibold text-gray-900">
          <ListChecks size={22} className="text-primary" />
          Việc của tôi
        </h1>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Tổng việc</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {data.counts.total}
          </p>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50 p-4">
          <p className="text-xs font-medium text-red-700">Quá hạn</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-red-700">
            {data.counts.overdue}
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-xs font-medium text-amber-700">Sắp hạn</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-amber-700">
            {data.counts.dueSoon}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Nguồn việc</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {
              (Object.keys(TYPE_LABELS) as MyWorkItemType[]).filter(
                (type) => data.counts.byType[type] > 0,
              ).length
            }
          </p>
        </div>
      </div>

      {notifications === null ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Không tải được thông báo.
        </p>
      ) : unreadNotifications.length > 0 ? (
        <NotificationsSection
          initialItems={unreadNotifications}
          roles={session.roles}
        />
      ) : null}

      <div className="flex flex-wrap gap-2">
        {filterTypes.map((filter) => {
          const active = selectedType === filter.type;
          const href =
            filter.type === null
              ? "/workspace/my-work"
              : `/workspace/my-work?type=${filter.type}`;
          return (
            <Link
              key={filter.label}
              href={href}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "border-primary bg-primary text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {filter.label}
              <span
                className={`rounded-full px-1.5 text-[10px] ${
                  active ? "bg-white/15" : "bg-slate-100 text-slate-500"
                }`}
              >
                {filter.count}
              </span>
            </Link>
          );
        })}
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center text-sm text-slate-500">
          Không có việc nào
          {selectedType ? ` thuộc nhóm ${TYPE_LABELS[selectedType]}` : ""}.
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item) => {
            const Icon = TYPE_ICONS[item.type];
            return (
              <li key={`${item.type}:${item.entityId}`}>
                <Link
                  href={item.actionHref}
                  className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 transition-colors hover:border-slate-300 hover:bg-slate-50"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                    <Icon size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                        {TYPE_LABELS[item.type]}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ring-1 ring-inset ${PRIORITY_CLASSES[item.priority]}`}
                      >
                        {PRIORITY_LABELS[item.priority]}
                      </span>
                    </span>
                    <span className="mt-1 block truncate text-sm font-medium text-slate-900">
                      {item.title}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>{item.status}</span>
                      {item.dueAt ? (
                        <span className="inline-flex items-center gap-1">
                          <Clock size={12} />
                          Hạn {shortDate(item.dueAt)}
                        </span>
                      ) : null}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
                    {item.actionLabel}
                    <ArrowRight
                      size={14}
                      className="transition-transform group-hover:translate-x-0.5"
                    />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {data.counts.overdue > 0 ? (
        <p className="flex items-center gap-1.5 text-xs text-red-600">
          <AlertTriangle size={14} />
          Có {data.counts.overdue} việc quá hạn cần xử lý trước.
        </p>
      ) : null}
    </div>
  );
}
