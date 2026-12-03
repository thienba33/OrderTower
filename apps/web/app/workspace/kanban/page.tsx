// SPDX-License-Identifier: Apache-2.0
import { redirect } from "next/navigation";
import { Columns3 } from "lucide-react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";
import { KanbanBoard, type KanbanTask } from "./kanban-board";

async function fetchTasks(): Promise<KanbanTask[]> {
  try {
    const response = await apiFetch("/workflow/tasks?limit=200");
    if (!response.ok) {
      return [];
    }
    return (await response.json()) as KanbanTask[];
  } catch {
    return [];
  }
}

export default async function KanbanPage() {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }
  if (!canAccessScreen("/workspace/kanban", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Kanban" />;
  }
  const tasks = await fetchTasks();

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="flex items-center gap-2 text-xl font-semibold text-gray-900">
          <Columns3 size={20} className="text-red-700" aria-hidden="true" />
          Kanban công việc
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          Task workflow theo trạng thái; nút chuyển chỉ hiện transition mà vai
          hiện tại được phép thực hiện. Mỗi lần chuyển đều ghi audit.
        </p>
      </header>
      <KanbanBoard tasks={tasks} />
    </div>
  );
}
