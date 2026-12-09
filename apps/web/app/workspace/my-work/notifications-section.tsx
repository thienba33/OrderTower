// SPDX-License-Identifier: Apache-2.0
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
} from "lucide-react";
import { canAccessScreen } from "@/lib/roles";
import type {
  ApiNotification,
  ApiNotificationType,
} from "../notifications/notification-types";

const TYPE_LABEL: Record<ApiNotificationType, string> = {
  "sla.overdue": "Quá hạn giao (SLA)",
  "sla.escalation": "Cảnh báo vượt cấp",
};

const TYPE_CLASS: Record<ApiNotificationType, string> = {
  "sla.overdue": "bg-amber-50 text-amber-800",
  "sla.escalation": "bg-red-50 text-red-800",
};

const TYPE_ICON: Record<ApiNotificationType, typeof AlertTriangle> = {
  "sla.overdue": AlertTriangle,
  "sla.escalation": ArrowUpCircle,
};

function resolveActionHref(
  actionHref: string | null,
  roles: readonly string[],
): string | null {
  if (!actionHref) {
    return null;
  }
  if (canAccessScreen(actionHref, roles)) {
    return actionHref;
  }
  if (
    actionHref.startsWith("/orders/") &&
    canAccessScreen("/driver", roles)
  ) {
    return `/driver/${actionHref.slice("/orders/".length)}`;
  }
  return null;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "--";
  }
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export default function NotificationsSection({
  initialItems,
  roles,
}: {
  initialItems: ApiNotification[];
  roles: string[];
}) {
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [error, setError] = useState("");

  if (items.length === 0) {
    return null;
  }

  async function markRead(id: number): Promise<void> {
    setError("");
    setBusyId(id);
    try {
      const response = await fetch(`/api/notifications/${id}/read`, {
        method: "POST",
      });
      if (!response.ok) {
        throw new Error("Không thực hiện được, vui lòng thử lại sau.");
      }
      const updated = (await response.json()) as ApiNotification;
      if (updated.readAt !== null) {
        setItems((current) => current.filter((item) => item.id !== id));
      }
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Không đánh dấu được.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function markAllRead(): Promise<void> {
    setError("");
    setBulkBusy(true);
    try {
      const response = await fetch("/api/notifications/read-all", {
        method: "POST",
      });
      if (!response.ok) {
        throw new Error("Không thực hiện được, vui lòng thử lại sau.");
      }
      setItems([]);
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Không đánh dấu được.",
      );
    } finally {
      setBulkBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900">
          <AlertTriangle size={18} className="text-amber-600" />
          Thông báo chưa đọc ({items.length})
        </h2>
        <button
          type="button"
          onClick={markAllRead}
          disabled={bulkBusy}
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          <CheckCheck size={15} />
          {bulkBusy ? "Đang xử lý..." : "Đánh dấu tất cả đã đọc"}
        </button>
      </div>

      {error !== "" ? (
        <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      ) : null}

      <ul className="mt-3 flex flex-col gap-2">
        {items.map((item) => {
          const TypeIcon = TYPE_ICON[item.type] ?? AlertTriangle;
          const targetHref = resolveActionHref(item.actionHref, roles);
          return (
            <li
              key={item.id}
              className="flex flex-col gap-2 rounded-lg border border-l-4 border-l-red-500 bg-white p-3 md:flex-row md:items-start"
            >
              <div className="min-w-0 flex-1">
                <span
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium ${TYPE_CLASS[item.type]}`}
                >
                  <TypeIcon size={12} />
                  {TYPE_LABEL[item.type]}
                </span>
                <p className="mt-1.5 text-sm font-semibold text-gray-900">
                  {item.title}
                </p>
                <p className="mt-0.5 text-sm text-gray-600">{item.body}</p>
                <p className="mt-1 text-xs text-gray-400">
                  {formatDateTime(item.createdAt)}
                  {item.entityId ? ` · Đơn ${item.entityId}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 gap-2 md:flex-col">
                {targetHref ? (
                  <Link
                    href={targetHref}
                    className="inline-flex h-9 items-center justify-center gap-1 rounded-md bg-primary px-3 text-sm font-medium text-white hover:bg-slate-800"
                  >
                    Mở xử lý
                    <ChevronRight size={14} />
                  </Link>
                ) : null}
                <button
                  type="button"
                  onClick={() => markRead(item.id)}
                  disabled={busyId === item.id}
                  className="inline-flex h-9 items-center justify-center gap-1 rounded-md border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  <CheckCircle2 size={14} />
                  {busyId === item.id ? "Đang lưu..." : "Đã đọc"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
