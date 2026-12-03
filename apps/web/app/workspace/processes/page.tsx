// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";

interface WorkflowDefinition {
  definitionId: string;
  version: string;
  note?: string;
  states: string[];
  transitions: Array<{
    from: string;
    to: string;
    role: string;
    guard: string;
  }>;
  guards: string[];
  approvals: string[];
}

async function fetchDefinitions(): Promise<WorkflowDefinition[]> {
  try {
    const response = await apiFetch("/workflow/definitions");
    if (!response.ok) {
      return [];
    }
    const data: unknown = await response.json();
    return Array.isArray(data) ? (data as WorkflowDefinition[]) : [];
  } catch {
    return [];
  }
}

async function fetchBpmn(
  definitionId: string,
  version: string,
): Promise<string> {
  try {
    const response = await apiFetch(
      `/workflow/definitions/${encodeURIComponent(definitionId)}/versions/${encodeURIComponent(version)}/bpmn`,
    );
    return response.ok ? await response.text() : "";
  } catch {
    return "";
  }
}

export default async function ProcessesPage() {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }
  if (!canAccessScreen("/workspace/processes", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Quy trình BPMN" />;
  }

  const definitions = await fetchDefinitions();
  const active = definitions[0];
  const bpmn = active
    ? await fetchBpmn(active.definitionId, active.version)
    : "";

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold text-gray-900">
          Quy trình BPMN
        </h1>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-gray-600">
          Xem luồng đang active dưới dạng BPMN 2.0, tải tệp .bpmn để mở bằng
          công cụ thiết kế, và đối chiếu trạng thái/chuyển của engine JSON hiện
          tại. Bản preview BPMN nhận XML qua API nội bộ trước khi tạo version
          mới.
        </p>
      </header>

      {definitions.length === 0 ? (
        <p className="rounded-xl border border-dashed border-gray-300 bg-white p-6 text-sm text-gray-600">
          Chưa đọc được định nghĩa luồng từ API.
        </p>
      ) : (
        definitions.map((definition) => (
          <section
            key={`${definition.definitionId}@${definition.version}`}
            className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  {definition.definitionId}{" "}
                  <span className="text-sm font-normal text-gray-500">
                    v{definition.version}
                  </span>
                </h2>
                <p className="mt-1 text-sm text-gray-600">
                  {definition.states.length} trạng thái ·{" "}
                  {definition.transitions.length} chuyển ·{" "}
                  {definition.guards.length} guard ·{" "}
                  {definition.approvals.length} approval
                </p>
              </div>
              <Link
                className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100"
                href={`/api/workflow/bpmn?definitionId=${encodeURIComponent(
                  definition.definitionId,
                )}&version=${encodeURIComponent(definition.version)}`}
              >
                Tải BPMN 2.0
              </Link>
            </div>

            <div className="mt-5 overflow-x-auto">
              <div className="flex min-w-max items-center gap-2">
                {definition.states.map((state, index) => (
                  <div key={state} className="flex items-center gap-2">
                    <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700">
                      {state}
                    </span>
                    {index < definition.states.length - 1 ? (
                      <span className="text-slate-400">→</span>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-6 overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-gray-200 text-xs uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-3 py-2">Từ</th>
                    <th className="px-3 py-2">Đến</th>
                    <th className="px-3 py-2">Vai</th>
                    <th className="px-3 py-2">Guard</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {definition.transitions.map((transition) => (
                    <tr key={`${transition.from}-${transition.to}`}>
                      <td className="px-3 py-2 text-gray-700">
                        {transition.from}
                      </td>
                      <td className="px-3 py-2 text-gray-700">
                        {transition.to}
                      </td>
                      <td className="px-3 py-2 text-gray-700">
                        {transition.role}
                      </td>
                      <td className="px-3 py-2 text-gray-600">
                        {transition.guard || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {definition.definitionId === active?.definitionId ? (
              <details className="mt-5">
                <summary className="cursor-pointer text-sm font-medium text-gray-700">
                  Xem XML BPMN
                </summary>
                <pre className="mt-3 max-h-80 overflow-auto rounded-lg bg-slate-950 p-4 text-xs leading-5 text-slate-100">
                  {bpmn}
                </pre>
              </details>
            ) : null}
          </section>
        ))
      )}
    </div>
  );
}
