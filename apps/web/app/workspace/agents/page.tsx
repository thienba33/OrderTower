// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { redirect } from "next/navigation";
import { Bot, Sparkles, Wrench } from "lucide-react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";

interface OpenApiSpec {
  paths?: Record<string, Record<string, { tags?: string[]; summary?: string }>>;
}

interface Tool {
  method: string;
  path: string;
  summary: string;
  tag: string;
}

async function fetchTools(): Promise<Tool[]> {
  try {
    const response = await apiFetch("/openapi.json");
    if (!response.ok) {
      return [];
    }
    const spec = (await response.json()) as OpenApiSpec;
    const tools: Tool[] = [];
    for (const [path, operations] of Object.entries(spec.paths ?? {})) {
      for (const [method, operation] of Object.entries(operations)) {
        if (!["get", "post", "patch", "put", "delete"].includes(method)) {
          continue;
        }
        tools.push({
          method: method.toUpperCase(),
          path,
          summary: operation.summary ?? "",
          tag: operation.tags?.[0] ?? "Khác",
        });
      }
    }
    return tools;
  } catch {
    return [];
  }
}

const AGENTS = [
  {
    id: "order-agent",
    name: "Order agent",
    description:
      "Tìm/chi tiết đơn, timeline, shipment, SLA; soạn draft hủy đơn và chờ con người xác nhận.",
    tags: ["Orders", "Shipments", "Approvals"],
  },
  {
    id: "data-agent",
    name: "Data agent",
    description:
      "BI forecast, bất thường, DX-Score, cold data, catalog/quality và lineage.",
    tags: ["BI", "Catalog", "System"],
  },
  {
    id: "workflow-agent",
    name: "Workflow agent",
    description:
      "Task inbox, BPMN runtime, uỷ quyền và approval center; chỉ đọc trạng thái.",
    tags: ["Workflow", "Approvals"],
  },
];

export default async function AgentsPage() {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }
  if (!canAccessScreen("/workspace/agents", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Agent registry" />;
  }
  const tools = await fetchTools();

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="flex items-center gap-2 text-xl font-semibold text-gray-900">
          <Bot size={20} className="text-red-700" aria-hidden="true" />
          Agent registry
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          Danh mục agent nội bộ, tool được phép và điểm vào trợ lý AI. Agent chỉ
          đọc dữ liệu; hành động ghi phải qua confirmation gate của con người.
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-3">
        {AGENTS.map((agent) => {
          const agentTools = tools.filter((tool) =>
            agent.tags.some((tag) => tool.tag === tag),
          );
          return (
            <section
              key={agent.id}
              className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4"
            >
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900">
                  <Sparkles size={15} className="text-red-700" />
                  {agent.name}
                </h2>
                <p className="mt-1 text-xs leading-5 text-gray-600">
                  {agent.description}
                </p>
              </div>
              <div className="text-xs text-gray-500">
                <span className="inline-flex items-center gap-1 font-medium text-gray-700">
                  <Wrench size={12} /> {agentTools.length} tool
                </span>
              </div>
              <ul className="max-h-40 space-y-1 overflow-auto text-xs text-gray-600">
                {agentTools.slice(0, 12).map((tool) => (
                  <li key={`${tool.method}-${tool.path}`}>
                    <span className="font-mono text-[10px] font-semibold text-slate-500">
                      {tool.method}
                    </span>{" "}
                    <span className="font-mono">{tool.path}</span>
                  </li>
                ))}
              </ul>
              <Link
                href="/workspace/assistant"
                className="mt-auto rounded-md bg-slate-900 px-3 py-1.5 text-center text-xs font-semibold text-white"
              >
                Mở trợ lý AI
              </Link>
            </section>
          );
        })}
      </div>

      <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-gray-600">
        <h2 className="text-sm font-semibold text-gray-900">Nguyên tắc an toàn</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5">
          <li>Tool chỉ đọc mặc định; tool ghi phải có approval/confirmation.</li>
          <li>Câu trả lời có citation; fallback luật khi model lỗi/hết quota.</li>
          <li>Không đưa PII thô vào prompt; dùng mã đơn và dữ liệu đã mask.</li>
          <li>Mọi lần chạy ghi audit và metrics để truy vết chi phí/lỗi.</li>
        </ul>
      </section>
    </div>
  );
}
