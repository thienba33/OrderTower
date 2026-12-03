// SPDX-License-Identifier: Apache-2.0
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Archive,
  Ban,
  Briefcase,
  ClipboardList,
  Clock,
  Headset,
  Layers,
  LayoutGrid,
  LocateFixed,
  MapPin,
  Package,
  PackageCheck,
  Settings,
  Smartphone,
  Truck,
  User,
  Zap,
} from "lucide-react";
import { WORKSPACE_SPACES } from "./workspace-spaces";

export type NavLeaf = {
  badge?: string;
  href: string;
  icon: LucideIcon;
  label: string;
};

export type NavSection = {
  /** Nhóm con (dùng cho folder Tier 2/Tier 3). */
  children?: NavSection[];
  /** Icon nhóm (tùy chọn). */
  icon?: LucideIcon;
  /** Màu icon nhóm; giữ chuỗi tĩnh để Tailwind quét được. */
  iconClass?: string;
  items: NavLeaf[];
  label: string;
};

// Mục trên cùng, dùng riêng ngoài các nhóm.
export const NAV_TOP: NavLeaf = {
  href: "/",
  icon: LayoutGrid,
  label: "Tổng quan",
};

// Tầng 2 chia theo đúng 4 không gian H-P-D-I để sidebar không còn một
// danh sách 19 mục dài.
const WORKSPACE_SECTIONS: NavSection[] = WORKSPACE_SPACES.map((space) => ({
  icon: space.icon,
  iconClass: space.iconClass,
  label: `${space.code} — ${space.title.replace(/ số$/, '')}`,
  items: space.items.map((item) => ({
    href: item.href,
    icon: item.icon,
    label: item.label,
  })),
}));

// Folder cha "Tier 2 — Không gian số H-P-D-I" bọc 4 nhóm H/P/D/I và trang
// tổng quan. Mở folder này không đóng các folder khác.
const TIER2_GROUP: NavSection = {
  icon: Layers,
  label: "Tier 2 — Không gian số H-P-D-I",
  items: [
    { href: "/workspace", icon: LayoutGrid, label: "Tổng quan H-P-D-I" },
  ],
  children: WORKSPACE_SECTIONS,
};

// Tier 3 bọc nghiệp vụ OMS + hai nhóm phụ Hệ thống và Di động.
const TIER3_GROUP: NavSection = {
  icon: Briefcase,
  label: "Tier 3 — Nghiệp vụ OMS",
  items: [
    { href: "/orders", icon: ClipboardList, label: "Đơn hàng" },
    { href: "/ticket-queue", icon: Clock, label: "Hàng chờ duyệt ticket" },
    { href: "/restricted-list", icon: Ban, label: "Danh sách hạn chế" },
    { href: "/address-split", icon: MapPin, label: "Phân tích địa chỉ" },
    { href: "/distribution", icon: Package, label: "Phân phối đơn" },
    { href: "/warehouse", icon: Archive, label: "Kho và tồn kho" },
    { href: "/warehouse/my-work", icon: PackageCheck, label: "Việc của tôi (kho)" },
    { href: "/fleet-twin", icon: Activity, label: "Giám sát đội xe" },
    { href: "/dispatch-waves", icon: Truck, label: "Điều xe theo đợt" },
    { href: "/customer-care", icon: Headset, label: "Chăm sóc khách hàng" },
  ],
  children: [
    {
      icon: Settings,
      label: "Hệ thống",
      items: [
        { href: "/admin", icon: Settings, label: "Quản trị hệ thống" },
        { href: "/admin/automation", icon: Zap, label: "Tự động hóa" },
      ],
    },
    {
      icon: Smartphone,
      label: "Di động và mô phỏng",
      items: [
        { href: "/driver", icon: User, label: "Tài xế" },
        { href: "/tracking", icon: LocateFixed, label: "Theo dõi đơn hàng" },
      ],
    },
  ],
};

// Nhóm theo dòng không gian năng lực H-P-D-I của đề OLP 2026, tách khỏi
// nghiệp vụ OMS (Tier 3) để người xem thấy rõ ranh giới 3 tầng.
export const NAV_SECTIONS: NavSection[] = [TIER2_GROUP, TIER3_GROUP];

// Build workspace-only (apps/workspace): ẩn Tier 3 OMS; web đầy đủ giữ nguyên.
export function visibleNavSections(): NavSection[] {
  if (process.env.NEXT_PUBLIC_OMS_ONLY === '1') {
    return NAV_SECTIONS.filter((section) =>
      section.label.startsWith('Tier 3'),
    );
  }
  if (process.env.NEXT_PUBLIC_WORKSPACE_ONLY === '1') {
    return NAV_SECTIONS.filter((section) => section.label.startsWith('Tier 2'));
  }
  return NAV_SECTIONS;
}

// App workspace tách rời chỉ có Tier 2 nên "Tổng quan" trỏ thẳng `/workspace`;
// web chính giữ "Tổng quan" là trang chủ nghiệp vụ `/`.
export function visibleNavTop(): NavLeaf {
  if (process.env.NEXT_PUBLIC_WORKSPACE_ONLY === '1') {
    return { href: "/workspace", icon: LayoutGrid, label: "Tổng quan" };
  }
  return NAV_TOP;
}
