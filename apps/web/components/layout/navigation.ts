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
  Truck,
  User,
  Zap,
} from "lucide-react";
import { WORKSPACE_GROUPS } from "./workspace-spaces";

export type NavLeaf = {
  badge?: string;
  href: string;
  icon: LucideIcon;
  label: string;
};

export type NavSection = {
  /** Id ổn định, dùng để lọc section và mở nhóm mặc định; không dùng label. */
  id: string;
  /** Nhóm con. */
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

// Nhóm chức năng của Tầng 2, lấy từ workspace-spaces.
const WORKSPACE_SECTIONS: NavSection[] = WORKSPACE_GROUPS.map((group) => ({
  id: group.id,
  icon: group.icon,
  iconClass: group.iconClass,
  label: group.label,
  items: group.items.map((item) => ({
    href: item.href,
    icon: item.icon,
    label: item.label,
  })),
}));

// Mục lớn "Nghiệp vụ" là Tier 3: nghiệp vụ OMS gom theo chức năng.
// Tổng quan (/) nằm riêng ở NAV_TOP, ngay trên mục này.
const OMS_SECTION: NavSection = {
  id: "oms",
  icon: Briefcase,
  label: "Nghiệp vụ",
  items: [],
  children: [
    {
      id: "oms-orders",
      icon: ClipboardList,
      label: "Đơn hàng",
      items: [
        {
          href: "/orders",
          icon: ClipboardList,
          label: "Đơn hàng",
        },
        {
          href: "/address-split",
          icon: MapPin,
          label: "Phân tích địa chỉ",
        },
        {
          href: "/distribution",
          icon: Package,
          label: "Phân phối đơn",
        },
        {
          href: "/ticket-queue",
          icon: Clock,
          label: "Hàng chờ duyệt ticket",
        },
        {
          href: "/restricted-list",
          icon: Ban,
          label: "Danh sách hạn chế",
        },
      ],
    },
    {
      id: "oms-warehouse",
      icon: Archive,
      label: "Kho và vận chuyển",
      items: [
        {
          href: "/warehouse",
          icon: Archive,
          label: "Kho và tồn kho",
        },
        {
          href: "/warehouse/my-work",
          icon: PackageCheck,
          label: "Việc của tôi (kho)",
        },
        {
          href: "/fleet-twin",
          icon: Activity,
          label: "Giám sát đội xe",
        },
        {
          href: "/dispatch-waves",
          icon: Truck,
          label: "Điều xe theo đợt",
        },
      ],
    },
    {
      id: "oms-customers",
      icon: Headset,
      label: "Khách hàng",
      items: [
        {
          href: "/customer-care",
          icon: Headset,
          label: "Chăm sóc khách hàng",
        },
      ],
    },
    {
      id: "oms-system",
      icon: Settings,
      label: "Hệ thống",
      items: [
        {
          href: "/admin",
          icon: Settings,
          label: "Quản trị hệ thống",
        },
        {
          href: "/admin/automation",
          icon: Zap,
          label: "Tự động hóa",
        },
        {
          href: "/driver",
          icon: User,
          label: "Tài xế",
        },
        {
          href: "/tracking",
          icon: LocateFixed,
          label: "Theo dõi đơn hàng",
        },
      ],
    },
  ],
};

// Mục lớn "Không gian làm việc" là Tier 2: trang tổng quan của không gian
// nằm ngay đầu mục, các trang con gom theo chức năng, không chia H/P/D/I.
const WORKSPACE_SECTION: NavSection = {
  id: "workspace",
  icon: Layers,
  label: "Không gian làm việc",
  items: [
    {
      href: "/workspace",
      icon: LayoutGrid,
      label: "Không gian làm việc",
    },
  ],
  children: WORKSPACE_SECTIONS,
};

// Sidebar có 2 mục lớn, mỗi mục là 1 tầng: Nghiệp vụ (Tier 3) và
// Không gian làm việc (Tier 2). Không ghi chữ Tier trên sidebar.
export const NAV_SECTIONS: NavSection[] = [OMS_SECTION, WORKSPACE_SECTION];

// Build workspace-only (apps/workspace): chỉ giữ mục workspace; build
// oms-only (apps/oms): chỉ giữ mục nghiệp vụ. Lọc theo id ổn định.
export function visibleNavSections(): NavSection[] {
  if (process.env.NEXT_PUBLIC_OMS_ONLY === '1') {
    return NAV_SECTIONS.filter((section) => section.id === 'oms');
  }
  if (process.env.NEXT_PUBLIC_WORKSPACE_ONLY === '1') {
    return NAV_SECTIONS.filter((section) => section.id === 'workspace');
  }
  return NAV_SECTIONS;
}

// App workspace tách rời chỉ có Tier 2 nên "Tổng quan" trỏ thẳng `/workspace`;
// web chính giữ "Tổng quan" là trang chủ nghiệp vụ `/`.
export function visibleNavTop(): NavLeaf {
  if (process.env.NEXT_PUBLIC_WORKSPACE_ONLY === '1') {
    return {
      href: "/workspace",
      icon: LayoutGrid,
      label: "Tổng quan",
    };
  }
  return NAV_TOP;
}
