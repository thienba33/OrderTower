// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { redirect } from "next/navigation";
import { Search } from "lucide-react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";

interface OrderItem {
  id: string;
  customer: string;
  state: string;
  phone: string | null;
}

interface FileItem {
  id: string;
  title: string | null;
  originalName: string;
  documentId: string;
  version: number;
  isCurrent: boolean;
  orderId: string | null;
}

interface AuditItem {
  seq: number;
  action: string;
  actor: string;
  orderId: string;
  at: string;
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

export default async function SearchPage({
  searchParams,
}: {
  searchParams: { q?: string };
}) {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }
  if (!canAccessScreen("/workspace/search", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Tìm kiếm" />;
  }
  const q = (searchParams.q ?? "").trim();
  const [orders, files, audit] = q
    ? await Promise.all([
        fetchJson<OrderItem[]>("/orders"),
        fetchJson<FileItem[]>("/files"),
        fetchJson<{ items: AuditItem[] }>(
          `/audit/search?q=${encodeURIComponent(q)}&limit=20`,
        ),
      ])
    : [null, null, null];
  const needle = q.toLowerCase();
  const matchedOrders = (orders ?? [])
    .filter(
      (order) =>
        order.id.toLowerCase().includes(needle) ||
        order.customer.toLowerCase().includes(needle),
    )
    .slice(0, 20);
  const matchedFiles = (files ?? [])
    .filter(
      (file) =>
        (file.title ?? "").toLowerCase().includes(needle) ||
        file.originalName.toLowerCase().includes(needle) ||
        (file.orderId ?? "").toLowerCase().includes(needle),
    )
    .slice(0, 20);
  const matchedAudit = audit?.items ?? [];

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="flex items-center gap-2 text-xl font-semibold text-gray-900">
          <Search size={20} className="text-red-700" aria-hidden="true" />
          Tìm kiếm hợp nhất
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          Tìm đơn hàng, tài liệu và audit trong một lần. Kết quả được lọc theo
          quyền của vai hiện tại.
        </p>
      </header>

      <form
        action="/workspace/search"
        method="get"
        className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-4"
      >
        <input
          name="q"
          defaultValue={q}
          placeholder="Nhập mã đơn, tên khách, tên tệp hoặc hành động audit..."
          className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
          aria-label="Từ khóa tìm kiếm"
        />
        <button
          type="submit"
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
        >
          Tìm
        </button>
      </form>

      {!q ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-sm text-gray-500">
          Nhập từ khóa để bắt đầu. Ví dụ: DH-1001, hợp đồng, file.uploaded.
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-gray-900">
              Đơn hàng ({matchedOrders.length})
            </h2>
            <ul className="mt-2 divide-y divide-slate-100 text-sm">
              {matchedOrders.length === 0 ? (
                <li className="py-3 text-gray-500">Không có kết quả.</li>
              ) : (
                matchedOrders.map((order) => (
                  <li key={order.id} className="py-2">
                    <Link
                      href={`/orders/${encodeURIComponent(order.id)}`}
                      className="font-medium text-red-700 hover:underline"
                    >
                      {order.id}
                    </Link>
                    <span className="ml-2 text-gray-600">{order.customer}</span>
                    <div className="text-xs text-gray-500">{order.state}</div>
                  </li>
                ))
              )}
            </ul>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-gray-900">
              Tài liệu ({matchedFiles.length})
            </h2>
            <ul className="mt-2 divide-y divide-slate-100 text-sm">
              {matchedFiles.length === 0 ? (
                <li className="py-3 text-gray-500">Không có kết quả.</li>
              ) : (
                matchedFiles.map((file) => (
                  <li key={file.id} className="py-2">
                    <a
                      href={`/api/files/${encodeURIComponent(file.id)}/content`}
                      className="font-medium text-red-700 hover:underline"
                    >
                      {file.title ?? file.originalName}
                    </a>
                    <div className="text-xs text-gray-500">
                      {file.documentId} · v{file.version}
                      {file.isCurrent ? " · current" : " · cũ"}
                      {file.orderId ? ` · ${file.orderId}` : ""}
                    </div>
                  </li>
                ))
              )}
            </ul>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-gray-900">
              Audit ({matchedAudit.length})
            </h2>
            <ul className="mt-2 divide-y divide-slate-100 text-sm">
              {matchedAudit.length === 0 ? (
                <li className="py-3 text-gray-500">Không có kết quả.</li>
              ) : (
                matchedAudit.map((item) => (
                  <li key={`${item.seq}-${item.action}`} className="py-2">
                    <div className="font-medium text-gray-900">{item.action}</div>
                    <div className="text-xs text-gray-500">
                      #{item.seq} · {item.actor} · {item.orderId}
                    </div>
                  </li>
                ))
              )}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
