// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";

interface CatalogTable {
  name: string;
  domain: "core" | "oms" | "analytics" | "ai" | "system";
  rowEstimate: number;
}

interface QualityCheck {
  key: string;
  label: string;
  status: "pass" | "warn" | "fail";
  value: number | string;
  detail: string;
}

interface QualityReport {
  generatedAt: string;
  checks: QualityCheck[];
  passed: number;
  total: number;
  score: number;
}

const DOMAIN_LABEL: Record<CatalogTable["domain"], string> = {
  core: "Tier 1 · Core",
  oms: "Tier 3 · OMS",
  analytics: "D · Analytics",
  ai: "I · AI",
  system: "Hệ thống",
};

async function fetchJson<T>(path: string): Promise<T | null> {
  try {
    const response = await apiFetch(path);
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function StatusIcon({ status }: { status: QualityCheck["status"] }) {
  if (status === "pass") {
    return <CheckCircle2 size={15} className="text-green-600" aria-hidden="true" />;
  }
  if (status === "warn") {
    return <AlertTriangle size={15} className="text-amber-600" aria-hidden="true" />;
  }
  return <XCircle size={15} className="text-red-600" aria-hidden="true" />;
}

export default async function CatalogPage() {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }
  if (!canAccessScreen("/workspace/catalog", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Danh mục dữ liệu" />;
  }

  const [tables, quality] = await Promise.all([
    fetchJson<CatalogTable[]>("/catalog/tables"),
    fetchJson<QualityReport>("/catalog/quality"),
  ]);

  const grouped = new Map<string, CatalogTable[]>();
  for (const table of tables ?? []) {
    const list = grouped.get(table.domain) ?? [];
    list.push(table);
    grouped.set(table.domain, list);
  }

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold text-gray-900">
          Danh mục và chất lượng dữ liệu
        </h1>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-gray-600">
          Tier 2 D: catalog bảng theo tầng và bộ kiểm tra chất lượng dữ liệu
          thật (PII, tồn kho, trùng đơn, workflow, audit). Dùng để chứng minh
          phả hệ/nguồn gốc dữ liệu trước khi mở rộng sang OpenMetadata.
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900">
              <Database size={16} className="text-slate-700" aria-hidden="true" />
              Catalog bảng dữ liệu
            </h2>
            <span className="text-xs text-gray-500">
              {(tables ?? []).length} bảng
            </span>
          </div>
          <p className="mt-1 text-xs text-gray-500">
            Số dòng là ước lượng từ PostgreSQL; RLS vẫn áp dụng khi đọc dữ liệu
            nghiệp vụ.
          </p>

          <div className="mt-4 space-y-4">
            {Array.from(grouped.entries()).map(([domain, rows]) => (
              <div key={domain}>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {DOMAIN_LABEL[domain as CatalogTable["domain"]] ?? domain}
                </h3>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {rows.map((table) => (
                    <span
                      key={table.name}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700"
                      title={`~${table.rowEstimate.toLocaleString("vi-VN")} dòng`}
                    >
                      {table.name}
                      <span className="text-[10px] text-slate-400">
                        ~{table.rowEstimate}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            ))}
            {!tables ? (
              <p className="text-sm text-gray-500">Không tải được catalog.</p>
            ) : null}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900">
              <ShieldCheck size={16} className="text-slate-700" aria-hidden="true" />
              Chất lượng dữ liệu
            </h2>
            {quality ? (
              <span
                className={
                  quality.score === 100
                    ? "rounded-full bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700"
                    : "rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700"
                }
              >
                {quality.passed}/{quality.total} · {quality.score}%
              </span>
            ) : null}
          </div>

          <ul className="mt-4 divide-y divide-slate-100">
            {(quality?.checks ?? []).map((check) => (
              <li key={check.key} className="flex items-start gap-3 py-3">
                <span className="mt-0.5">
                  <StatusIcon status={check.status} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-gray-900">
                      {check.label}
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-gray-600">
                      {String(check.value)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs leading-5 text-gray-500">
                    {check.detail}
                  </p>
                </div>
              </li>
            ))}
            {!quality ? (
              <li className="py-3 text-sm text-gray-500">
                Không tải được báo cáo chất lượng.
              </li>
            ) : null}
          </ul>

          <Link
            href="/workspace/analytics"
            className="mt-4 inline-flex text-xs font-medium text-red-700 hover:underline"
          >
            Mở BI và phả hệ dữ liệu →
          </Link>
        </section>
      </div>
    </div>
  );
}
