"use client";

// SPDX-License-Identifier: Apache-2.0
import { useState } from "react";

export interface KanbanTask {
  id: string;
  instanceId: string;
  businessKey: string;
  currentState: string;
  dueAt: string | null;
  slaState: "normal" | "due-soon" | "overdue";
  ageMinutes: number;
  delegatedFrom: string | null;
  availableTransitions: { to: string; role: string; guard: string }[];
}

export function KanbanBoard({ tasks }: { tasks: KanbanTask[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const columns = Array.from(new Set(tasks.map((task) => task.currentState)));

  async function move(task: KanbanTask, to: string) {
    setBusy(task.id);
    setError(null);
    try {
      const response = await fetch(
        `/api/workflow/instances/${encodeURIComponent(task.instanceId)}/transitions`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ to }),
        },
      );
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          message?: unknown;
        } | null;
        setError(
          typeof data?.message === "string"
            ? data.message
            : `Chuyển trạng thái lỗi ${response.status}.`,
        );
        return;
      }
      window.location.reload();
    } catch {
      setError("Không gọi được API workflow.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {error ? (
        <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      ) : null}
      <div className="flex gap-3 overflow-x-auto pb-2">
        {columns.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-sm text-gray-500">
            Không có task đang mở.
          </p>
        ) : (
          columns.map((column) => {
            const items = tasks.filter((task) => task.currentState === column);
            return (
              <section
                key={column}
                className="flex w-72 shrink-0 flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
              >
                <header className="flex items-center justify-between text-sm font-semibold text-gray-900">
                  {column}
                  <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-gray-500">
                    {items.length}
                  </span>
                </header>
                {items.map((task) => (
                  <article
                    key={task.id}
                    className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-red-700">
                        {task.businessKey}
                      </span>
                      <span
                        className={
                          task.slaState === "overdue"
                            ? "text-[10px] font-semibold text-red-700"
                            : task.slaState === "due-soon"
                              ? "text-[10px] font-semibold text-amber-700"
                              : "text-[10px] text-slate-400"
                        }
                      >
                        {task.slaState === "overdue"
                          ? "quá hạn"
                          : task.slaState === "due-soon"
                            ? "sắp hạn"
                            : `${task.ageMinutes} phút`}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-gray-600">
                      {task.currentState}
                    </div>
                    {task.delegatedFrom ? (
                      <div className="mt-1 text-[10px] text-slate-500">
                        uỷ quyền từ {task.delegatedFrom}
                      </div>
                    ) : null}
                    <div className="mt-2 flex flex-wrap gap-1">
                      {task.availableTransitions.map((transition) => (
                        <button
                          key={transition.to}
                          type="button"
                          disabled={busy === task.id}
                          onClick={() => move(task, transition.to)}
                          title={`Vai ${transition.role}`}
                          className="rounded bg-slate-900 px-2 py-1 text-[10px] font-semibold text-white disabled:opacity-50"
                        >
                          → {transition.to}
                        </button>
                      ))}
                    </div>
                  </article>
                ))}
              </section>
            );
          })
        )}
      </div>
    </div>
  );
}
