// SPDX-License-Identifier: Apache-2.0
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Archive,
  Ban,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Headset,
  Layers,
  LayoutGrid,
  ListChecks,
  LocateFixed,
  MapPin,
  Package,
  PackageCheck,
  Settings,
  Sparkles,
  Truck,
  User,
  Zap,
} from "lucide-react";

export type NavLeaf = {
  badge?: string;
  href: string;
  icon: LucideIcon;
  label: string;
};

export type NavSection = {
  /** Id ổn định, dùng để lọc section. */
  id: string;
  label: string;
  items: NavLeaf[];
};

// Mục trên cùng, dùng riêng ngoài các nhóm.
export const NAV_TOP: NavLeaf = {
  href: "/",
  icon: LayoutGrid,
  label: "Tổng quan",
};

// Đủ 20 mục thật, gom phẳng theo mockup: Vận hành / Phân tích / Hệ thống.
// "Việc của tôi" (workspace) nằm trong khối riêng ở đầu Sidebar, không
// nằm trong 3 nhóm này; "Tổng quan" nằm trong khối đó (dòng đầu).
// Thứ tự trong nhóm theo đúng thứ tự menu chuẩn trong lib/roles.ts.
const OPS_ITEMS: NavLeaf[] = [
  { href: "/orders", icon: ClipboardList, label: "Đơn hàng" },
  { href: "/address-split", icon: MapPin, label: "Phân tích địa chỉ" },
  { href: "/distribution", icon: Package, label: "Phân phối đơn" },
  { href: "/ticket-queue", icon: Clock, label: "Hàng chờ duyệt ticket" },
  { href: "/workspace/approvals", icon: ClipboardCheck, label: "Phê duyệt" },
  { href: "/restricted-list", icon: Ban, label: "Danh sách hạn chế" },
  { href: "/warehouse", icon: Archive, label: "Kho và tồn kho" },
  { href: "/warehouse/my-work", icon: PackageCheck, label: "Việc của tôi (kho)" },
  { href: "/fleet-twin", icon: Activity, label: "Giám sát đội xe" },
  { href: "/dispatch-waves", icon: Truck, label: "Điều xe theo đợt" },
  { href: "/customer-care", icon: Headset, label: "Chăm sóc khách hàng" },
  { href: "/driver", icon: User, label: "Tài xế" },
  { href: "/tracking", icon: LocateFixed, label: "Theo dõi đơn hàng" },
];

const ANALYTICS_ITEMS: NavLeaf[] = [
  { href: "/workspace", icon: Layers, label: "Không gian làm việc" },
  { href: "/workspace/analytics", icon: BarChart3, label: "Phân tích" },
  { href: "/workspace/assistant", icon: Sparkles, label: "Trợ lý AI" },
];

const SYSTEM_ITEMS: NavLeaf[] = [
  { href: "/admin", icon: Settings, label: "Quản trị hệ thống" },
  { href: "/admin/automation", icon: Zap, label: "Tự động hóa" },
];

export const NAV_SECTIONS: NavSection[] = [
  { id: "ops", label: "Vận hành", items: OPS_ITEMS },
  { id: "analytics", label: "Phân tích", items: ANALYTICS_ITEMS },
  { id: "system", label: "Hệ thống", items: SYSTEM_ITEMS },
];

// Mục thuộc Tier 3 (OMS) và Tier 2 (workspace), để lọc theo bản build.
const OMS_HREFS = new Set([
  "/orders",
  "/address-split",
  "/distribution",
  "/ticket-queue",
  "/restricted-list",
  "/warehouse",
  "/warehouse/my-work",
  "/fleet-twin",
  "/dispatch-waves",
  "/customer-care",
  "/driver",
  "/tracking",
]);

const WORKSPACE_HREFS = new Set([
  "/workspace",
  "/workspace/my-work",
  "/workspace/approvals",
  "/workspace/analytics",
  "/workspace/assistant",
]);

// Build workspace-only (apps/workspace): chỉ giữ mục workspace; build
// oms-only (apps/oms): chỉ giữ mục nghiệp vụ. Lọc theo id ổn định.
export function visibleNavSections(): NavSection[] {
  if (process.env.NEXT_PUBLIC_OMS_ONLY === "1") {
    return NAV_SECTIONS.map((section) => ({
      ...section,
      items: section.items.filter((item) => OMS_HREFS.has(item.href)),
    })).filter((section) => section.items.length > 0);
  }
  if (process.env.NEXT_PUBLIC_WORKSPACE_ONLY === "1") {
    return NAV_SECTIONS.map((section) => ({
      ...section,
      items: section.items.filter((item) => WORKSPACE_HREFS.has(item.href)),
    })).filter((section) => section.items.length > 0);
  }
  return NAV_SECTIONS;
}

// App workspace tách rời chỉ có Tier 2 nên "Tổng quan" trỏ thẳng `/workspace`;
// web chính giữ "Tổng quan" là trang chủ nghiệp vụ `/`.
export function visibleNavTop(): NavLeaf {
  if (process.env.NEXT_PUBLIC_WORKSPACE_ONLY === "1") {
    return {
      href: "/workspace",
      icon: LayoutGrid,
      label: "Tổng quan",
    };
  }
  return NAV_TOP;
}

// Icon dùng cho các dòng trong khối "Việc của tôi" ở Sidebar.
export const MY_WORK_ICONS = {
  overview: LayoutGrid,
  assignment: ListChecks,
  approval: CheckCircle2,
} as const;
