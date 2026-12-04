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
  /** Mô tả ngắn, chỉ hiện ở tooltip (title) trên sidebar. */
  description?: string;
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
  description: "Trang chủ theo vai.",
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
    description: item.description,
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
          description: "Luồng 9 trạng thái, rào chắn và audit.",
        },
        {
          href: "/address-split",
          icon: MapPin,
          label: "Phân tích địa chỉ",
          description: "Tách địa chỉ và xử lý đơn lỗi phân tách.",
        },
        {
          href: "/distribution",
          icon: Package,
          label: "Phân phối đơn",
          description: "Chia đơn telesale/kho và theo dõi tải.",
        },
        {
          href: "/ticket-queue",
          icon: Clock,
          label: "Hàng chờ duyệt ticket",
          description: "Yêu cầu hủy đơn và hoàn hàng đang chờ quyết định.",
        },
        {
          href: "/restricted-list",
          icon: Ban,
          label: "Danh sách hạn chế",
          description: "Danh sách khách hàng hạn chế và cảnh báo.",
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
          description: "Tồn khả dụng, giữ chỗ và việc đóng gói.",
        },
        {
          href: "/warehouse/my-work",
          icon: PackageCheck,
          label: "Việc của tôi (kho)",
          description: "Việc đóng gói của nhân viên kho.",
        },
        {
          href: "/fleet-twin",
          icon: Activity,
          label: "Giám sát đội xe",
          description: "Telemetry IT/OT của nghiệp vụ vận tải.",
        },
        {
          href: "/dispatch-waves",
          icon: Truck,
          label: "Điều xe theo đợt",
          description: "Điều xe theo đợt.",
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
          description: "Ticket, cuộc gọi, hoàn hàng và hạn chế.",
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
          description: "Quản trị hệ thống.",
        },
        {
          href: "/admin/automation",
          icon: Zap,
          label: "Tự động hóa",
          description: "Tự động hóa quy trình.",
        },
        {
          href: "/driver",
          icon: User,
          label: "Tài xế",
          description: "Màn hình tài xế.",
        },
        {
          href: "/tracking",
          icon: LocateFixed,
          label: "Theo dõi đơn hàng",
          description: "Tra cứu công khai bằng mã đơn và SĐT.",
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
      description: "Không gian làm việc chung: việc, duyệt, số liệu và AI.",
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
      description: "Không gian làm việc chung: việc, duyệt, số liệu và AI.",
    };
  }
  return NAV_TOP;
}
