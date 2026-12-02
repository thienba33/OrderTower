// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  ClipboardList,
  Database,
  Layers,
  Sparkles,
  Users,
  Workflow,
} from "lucide-react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";

type WorkspaceLink = {
  href: string;
  label: string;
  description: string;
};

type WorkspaceSpace = {
  code: "H" | "P" | "D" | "I";
  title: string;
  description: string;
  icon: typeof Users;
  links: WorkspaceLink[];
};

const SPACES: WorkspaceSpace[] = [
  {
    code: "H",
    title: "Con người số",
    description:
      "Môi trường làm việc, thông báo, việc của tôi và cộng tác theo vai trò.",
    icon: Users,
    links: [
      {
        href: "/workspace/my-work",
        label: "Việc của tôi",
        description: "Hợp nhất việc được giao, duyệt, ticket, thông báo.",
      },
      {
        href: "/workspace/notifications",
        label: "Thông báo",
        description: "Hộp thư theo vai, đánh dấu đã đọc.",
      },
      {
        href: "/",
        label: "Tổng quan theo vai",
        description: "KPI, việc của tôi và dữ liệu vận hành theo vai.",
      },
      {
        href: "/tracking",
        label: "Theo dõi đơn",
        description: "Tra cứu công khai bằng mã đơn và SĐT.",
      },
    ],
  },
  {
    code: "P",
    title: "Quy trình số",
    description:
      "Phê duyệt, hàng đợi công việc và tự động hóa quy trình có rào chắn.",
    icon: Workflow,
    links: [
      {
        href: "/workspace/documents",
        label: "Tài liệu e-Office",
        description: "Upload, quét mã độc, trình duyệt và theo dõi tài liệu.",
      },
      {
        href: "/workspace/approvals",
        label: "Hàng đợi duyệt",
        description: "Duyệt/từ chối các điểm nhạy cảm trong luồng đơn.",
      },
      {
        href: "/workspace/processes",
        label: "Quy trình BPMN",
        description: "Xem luồng active, tải BPMN 2.0 và đối chiếu trạng thái.",
      },
    ],
  },
  {
    code: "D",
    title: "Dữ liệu số",
    description:
      "BI, DX-Score, kho dữ liệu lạnh và phả hệ dữ liệu dùng chung.",
    icon: Database,
    links: [
      {
        href: "/workspace/analytics",
        label: "BI và DX-Score",
        description: "Dự báo, bất thường, đề xuất và điểm H-P-D-I.",
      },
      {
        href: "/workspace/catalog",
        label: "Catalog và chất lượng",
        description: "Danh mục bảng, kiểm tra PII, tồn kho, audit, workflow.",
      },
      {
        href: "/workspace/cold-data",
        label: "Kho dữ liệu lạnh",
        description: "Parquet trên S3, manifest và truy vấn lịch sử.",
      },
      {
        href: "/workspace/map",
        label: "Bản đồ phủ địa lý",
        description: "Tổng hợp đơn theo tỉnh/phường và vị trí đội xe.",
      },
    ],
  },
  {
    code: "I",
    title: "Trí tuệ số",
    description:
      "Trợ lý AI có citation, guardrail, fallback luật và confirmation gate.",
    icon: Sparkles,
    links: [
      {
        href: "/workspace/assistant",
        label: "Trợ lý AI",
        description: "Hỏi đáp dữ liệu vận hành, tool catalog và citation.",
      },
    ],
  },
];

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
  links: WorkspaceLink[],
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
    return <AccessDenied roles={session.roles} screenLabel="Không gian H-P-D-I" />;
  }
  // apps/workspace build độc lập chỉ hiển thị Tier 2, không quảng bá OMS.
  const showOms = process.env.WORKSPACE_ONLY !== "1";

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-red-700">
          <Layers size={16} aria-hidden="true" />
          Tier 2 · DX-OS Workspace
        </div>
        <h1 className="text-2xl font-semibold text-gray-900">
          Không gian năng lực số H-P-D-I
        </h1>
        <p className="max-w-3xl text-sm leading-6 text-gray-600">
          Lớp đệm năng lực số của DX-OS Open-Core. Các cổng dưới đây dùng API
          thật của Tier 1 (SSO, gateway, dữ liệu, workflow, audit, storage) và
          là nơi trình diễn tiến trình H → P → D → I. Nghiệp vụ đơn hàng nằm ở
          Tier 3 và được mở như một ứng dụng cắm-rút.
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        {SPACES.map((space) => {
          const Icon = space.icon;
          const links = visibleLinks(space.links, session.roles);
          return (
            <section
              key={space.code}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-sm font-bold text-white">
                  {space.code}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Icon size={16} className="text-red-700" aria-hidden="true" />
                    <h2 className="text-base font-semibold text-gray-900">
                      {space.title}
                    </h2>
                  </div>
                  <p className="mt-1 text-sm leading-6 text-gray-600">
                    {space.description}
                  </p>
                </div>
              </div>

              <ul className="mt-4 divide-y divide-slate-100">
                {links.length === 0 ? (
                  <li className="py-3 text-sm text-gray-500">
                    Vai hiện tại chưa có màn con trong không gian này.
                  </li>
                ) : (
                  links.map((link) => (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        className="group flex items-start justify-between gap-3 py-3"
                      >
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-gray-900 group-hover:text-red-700">
                            {link.label}
                          </span>
                          <span className="mt-0.5 block text-xs leading-5 text-gray-500">
                            {link.description}
                          </span>
                        </span>
                        <ArrowRight
                          size={16}
                          className="mt-1 shrink-0 text-slate-400 group-hover:text-red-700"
                          aria-hidden="true"
                        />
                      </Link>
                    </li>
                  ))
                )}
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
          <p className="mt-1 text-sm text-gray-600">
            Ứng dụng cắm-rút tiêu thụ dịch vụ lõi. Không chứa UI của nền tảng.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {visibleLinks(OMS_LINKS, session.roles).map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="group rounded-lg border border-slate-200 bg-white p-4"
              >
                <span className="flex items-center justify-between gap-2 text-sm font-medium text-gray-900 group-hover:text-red-700">
                  {link.label}
                  <ArrowRight size={14} className="text-slate-400" aria-hidden="true" />
                </span>
                <span className="mt-1 block text-xs leading-5 text-gray-500">
                  {link.description}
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
