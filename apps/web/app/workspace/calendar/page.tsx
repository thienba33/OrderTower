// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays, Clock, AlertTriangle } from "lucide-react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";

interface WorkflowTask {
  id: string;
  instanceId: string;
  businessKey: string;
  currentState: string;
  dueAt: string | null;
  slaState: "normal" | "due-soon" | "overdue";
  ageMinutes: number;
  delegatedFrom: string | null;
}

async function fetchTasks(): Promise<WorkflowTask[]> {
  try {
    const response = await apiFetch("/workflow/tasks?limit=200");
    if (!response.ok) {
      return [];
    }
    return (await response.json()) as WorkflowTask[];
  } catch {
    return [];
  }
}

function dayKey(value: string | null): string {
  if (!value) {
    return "no-due";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "no-due";
  }
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function dayLabel(key: string): string {
  if (key === "no-due") {
    return "Chưa có hạn";
  }
  const date = new Date(`${key}T00:00:00+07:00`);
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  }).format(date);
}

export default async function CalendarPage() {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }
  if (!canAccessScreen("/workspace/calendar", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Lịch công việc" />;
  }
  const tasks = await fetchTasks();
  const groups = new Map<string, WorkflowTask[]>();
  for (const task of tasks) {
    const key = dayKey(task.dueAt);
    groups.set(key, [...(groups.get(key) ?? []), task]);
  }
  const keys = Array.from(groups.keys()).sort((a, b) => {
    if (a === "no-due") return 1;
    if (b === "no-due") return -1;
    return a.localeCompare(b);
  });
  const overdue = tasks.filter((task) => task.slaState === "overdue");
  const dueSoon = tasks.filter((task) => task.slaState === "due-soon");

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="flex items-center gap-2 text-xl font-semibold text-gray-900">
          <CalendarDays size={20} className="text-red-700" aria-hidden="true" />
          Lịch công việc
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          Task workflow theo hạn xử lý (SLA), gồm việc quá hạn và sắp đến hạn.
          Dữ liệu lấy từ task inbox của vai hiện tại.
        </p>
        <div className="mt-2 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-red-50 px-2 py-1 font-medium text-red-700">
            {overdue.length} quá hạn
          </span>
          <span className="rounded-full bg-amber-50 px-2 py-1 font-medium text-amber-700">
            {dueSoon.length} sắp đến hạn
          </span>
          <span className="rounded-full bg-slate-100 px-2 py-1 font-medium text-slate-700">
            {tasks.length} task đang mở
          </span>
        </div>
      </header>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {keys.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-sm text-gray-500">
            Không có task nào đang mở.
          </p>
        ) : (
          keys.map((key) => {
            const items = groups.get(key) ?? [];
            return (
              <section
                key={key}
                className="rounded-xl border border-slate-200 bg-white p-4"
              >
                <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900">
                  <Clock size={15} className="text-slate-500" />
                  {dayLabel(key)}
                  <span className="ml-auto text-xs font-normal text-gray-500">
                    {items.length}
                  </span>
                </h2>
                <ul className="mt-2 divide-y divide-slate-100">
                  {items.map((task) => (
                    <li key={task.id} className="py-2 text-sm">
                      <Link
                        href={`/orders/${encodeURIComponent(task.businessKey)}`}
                        className="font-medium text-red-700 hover:underline"
                      >
                        {task.businessKey}
                      </Link>
                      <span className="ml-2 text-gray-600">
                        {task.currentState}
                      </span>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-gray-500">
                        {task.slaState === "overdue" ? (
                          <span className="inline-flex items-center gap-1 font-medium text-red-700">
                            <AlertTriangle size={12} /> quá hạn
                          </span>
                        ) : task.slaState === "due-soon" ? (
                          <span className="font-medium text-amber-700">
                            sắp đến hạn
                          </span>
                        ) : null}
                        <span>{task.ageMinutes} phút</span>
                        {task.delegatedFrom ? (
                          <span>uỷ quyền từ {task.delegatedFrom}</span>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })
        )}
      </div>
    </div>
  );
}
