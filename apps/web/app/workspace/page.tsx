// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  ClipboardList,
  Layers,
} from "lucide-react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";
import { WORKSPACE_GROUPS } from "@/components/layout/workspace-spaces";

type WorkspaceLink = {
  href: string;
  label: string;
  description: string;
};

const OMS_LINKS: WorkspaceLink[] = [
  {
    href: "/orders",
    label: "Đơn hàng",
    description: "Luồng 9 trạng thái, rào chắn và audit.",
  },
  {
    href: "/warehouse",
    label: "Kho và tồn kho",
    description: "Tồn khả dụng, giữ chỗ và việc đóng gói.",
  },
  {
    href: "/distribution",
    label: "Phân phối đơn",
    description: "Chia đơn telesale/kho và theo dõi tải.",
  },
  {
    href: "/customer-care",
    label: "Chăm sóc khách hàng",
    description: "Ticket, cuộc gọi, hoàn hàng và hạn chế.",
  },
  {
    href: "/fleet-twin",
    label: "Giám sát đội xe",
    description: "Telemetry IT/OT của nghiệp vụ vận tải (Tier 3).",
  },
];

function visibleLinks(
  links: readonly WorkspaceLink[],
  roles: readonly string[],
): WorkspaceLink[] {
  return links.filter((link) => canAccessScreen(link.href, roles));
}

export default async function WorkspacePage() {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }
  if (!canAccessScreen("/workspace", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Không gian làm việc" />;
  }
  // apps/workspace build độc lập chỉ hiển thị Tier 2, không quảng bá OMS.
  const showOms = process.env.WORKSPACE_ONLY !== "1";

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-red-700">
          <Layers size={16} aria-hidden="true" />
          OrderTower
        </div>
        <h1 className="text-2xl font-semibold text-gray-900">
          Không gian làm việc
        </h1>
        <p className="max-w-3xl text-sm leading-6 text-gray-600">
          Việc, duyệt, số liệu và AI của cả công ty, gom ở một chỗ.
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        {WORKSPACE_GROUPS.map((group) => {
          const Icon = group.icon;
          const links = visibleLinks(group.items, session.roles);
          if (links.length === 0) {
            return null;
          }
          return (
            <section
              key={group.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100">
                  <Icon size={20} className={group.iconClass} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold text-gray-900">
                      {group.label}
                    </h2>
                  </div>
                </div>
              </div>

              <ul className="mt-4 divide-y divide-slate-100">
                {links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      title={link.description}
                      className="group flex items-start justify-between gap-3 py-3"
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-gray-900 group-hover:text-red-700">
                          {link.label}
                        </span>
                      </span>
                      <ArrowRight
                        size={16}
                        className="mt-1 shrink-0 text-slate-400 group-hover:text-red-700"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {showOms ? (
        <section className="rounded-xl border border-slate-200 bg-slate-50 p-5">
          <div className="flex items-center gap-2">
            <ClipboardList size={16} className="text-slate-700" aria-hidden="true" />
            <h2 className="text-base font-semibold text-gray-900">
              Tier 3 · Ứng dụng nghiệp vụ OrderTower OMS
            </h2>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {visibleLinks(OMS_LINKS, session.roles).map((link) => (
              <Link
                key={link.href}
                href={link.href}
                title={link.description}
                className="group rounded-lg border border-slate-200 bg-white p-4"
              >
                <span className="flex items-center justify-between gap-2 text-sm font-medium text-gray-900 group-hover:text-red-700">
                  {link.label}
                  <ArrowRight size={14} className="text-slate-400" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900">
          <BarChart3 size={16} className="text-slate-700" aria-hidden="true" />
          Cách đọc kiến trúc
        </h2>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="font-medium text-gray-900">Tier 1 — Open-Core</dt>
            <dd className="mt-1 text-gray-600">
              Headless PaaS: Keycloak, APISIX/WAF, Postgres, SeaweedFS/ClamAV,
              workflow, audit, approvals, storage.
            </dd>
          </div>
          <div>
            <dt className="font-medium text-gray-900">Tier 2 — Workspace</dt>
            <dd className="mt-1 text-gray-600">
              Lớp đệm H-P-D-I: con người, quy trình, dữ liệu và trí tuệ số. Đây
              là ứng dụng minh họa của đề.
            </dd>
          </div>
          <div>
            <dt className="font-medium text-gray-900">Tier 3 — OMS</dt>
            <dd className="mt-1 text-gray-600">
              Ứng dụng nghiệp vụ đơn hàng/logistics cắm vào nền tảng lõi.
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
