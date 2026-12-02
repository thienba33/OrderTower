// SPDX-License-Identifier: Apache-2.0
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Archive,
  Ban,
  ClipboardList,
  Headset,
  LayoutGrid,
  LocateFixed,
  MapPin,
  Package,
  Settings,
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
  /** Chấm màu nhận diện không gian H-P-D-I (tùy chọn). */
  accentClass?: string;
  /** Mã và màu badge của không gian H-P-D-I (tùy chọn). */
  badgeClass?: string;
  code?: string;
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
// danh sách 19 mục dài. Thanh tab trong workspace dùng cùng nguồn dữ liệu.
const WORKSPACE_SECTIONS: NavSection[] = WORKSPACE_SPACES.map((space) => ({
  accentClass: space.dotClass,
  badgeClass: space.badgeClass,
  code: space.code,
  label: `Tier 2 — ${space.code} · ${space.title}`,
  items: space.items.map((item) => ({
    href: item.href,
    icon: item.icon,
    label: item.label,
  })),
}));

// Nhóm theo dòng không gian năng lực H-P-D-I của đề OLP 2026, tách khỏi
// nghiệp vụ OMS (Tier 3) để người xem thấy rõ ranh giới 3 tầng.
export const NAV_SECTIONS: NavSection[] = [
  ...WORKSPACE_SECTIONS,
  {
    items: [
      { href: "/orders", icon: ClipboardList, label: "Đơn hàng" },
      { href: "/restricted-list", icon: Ban, label: "Danh sách hạn chế" },
      { href: "/address-split", icon: MapPin, label: "Phân tích địa chỉ" },
      { href: "/distribution", icon: Package, label: "Phân phối đơn" },
      { href: "/warehouse", icon: Archive, label: "Kho và tồn kho" },
      { href: "/fleet-twin", icon: Activity, label: "Giám sát đội xe" },
      { href: "/customer-care", icon: Headset, label: "Chăm sóc khách hàng" },
    ],
    label: "Tier 3 — Nghiệp vụ OMS",
  },
  {
    items: [
      { href: "/admin", icon: Settings, label: "Quản trị hệ thống" },
      { href: "/admin/automation", icon: Zap, label: "Tự động hóa" },
    ],
    label: "Hệ thống",
  },
  {
    items: [
      { href: "/driver", icon: User, label: "Tài xế" },
      { href: "/tracking", icon: LocateFixed, label: "Theo dõi đơn hàng" },
    ],
    label: "Di động và mô phỏng",
  },
];

// Build workspace-only (apps/workspace): ẩn Tier 3 OMS; web đầy đủ giữ nguyên.
export function visibleNavSections(): NavSection[] {
  if (process.env.NEXT_PUBLIC_OMS_ONLY === '1') {
    return NAV_SECTIONS.filter(
      (section) =>
        section.label.startsWith('Tier 3') ||
        section.label.startsWith('Di động'),
    );
  }
  if (process.env.NEXT_PUBLIC_WORKSPACE_ONLY === '1') {
    return NAV_SECTIONS.filter((section) => section.label.startsWith('Tier 2'));
  }
  return NAV_SECTIONS;
}

// Ở app workspace, "Tổng quan" trỏ thẳng vào không gian H-P-D-I thay vì
// trang chủ nghiệp vụ của bản all-in-one.
export function visibleNavTop(): NavLeaf {
  if (process.env.NEXT_PUBLIC_WORKSPACE_ONLY === '1') {
    return { href: "/workspace", icon: LayoutGrid, label: "Tổng quan" };
  }
  return NAV_TOP;
}
