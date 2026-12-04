// SPDX-License-Identifier: Apache-2.0
"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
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
import { Pagination } from "@/components/ui/Pagination";

export type MyWorkItemType =
  | "workflow-task"
  | "approval"
  | "ticket"
  | "assignment"
  | "bi-recommendation"
  | "shipment";

export type MyWorkPriority = "overdue" | "due-soon" | "normal";

export interface MyWorkListItem {
  type: MyWorkItemType;
  title: string;
  entityId: string;
  status: string;
  priority: MyWorkPriority;
  dueAt: string | null;
  actionLabel: string;
  actionHref: string;
}

const PAGE_SIZE = 6;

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

export default function MyWorkList({ items }: { items: MyWorkListItem[] }) {
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(
    () => items.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [items, safePage],
  );
  const range =
    items.length === 0
      ? { start: 0, end: 0, total: 0 }
      : {
          start: (safePage - 1) * PAGE_SIZE + 1,
          end: Math.min(safePage * PAGE_SIZE, items.length),
          total: items.length,
        };

  return (
    <div>
      <ul className="flex flex-col gap-2">
        {paged.map((item) => {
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
      <div className="mt-2 rounded-xl border border-slate-200 bg-white">
        <Pagination
          page={safePage}
          totalPages={totalPages}
          onPageChange={setPage}
          range={range}
        />
      </div>
    </div>
  );
}
