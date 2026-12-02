// SPDX-License-Identifier: Apache-2.0
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Archive,
  Ban,
  BarChart3,
  Bell,
  Bot,
  BookOpen,
  CalendarDays,
  ClipboardList,
  Clock,
  Columns3,
  Database,
  FileText,
  FileSpreadsheet,
  HardDrive,
  Headset,
  Layers,
  LayoutGrid,
  ListChecks,
  LocateFixed,
  MapPin,
  Package,
  ScanText,
  Search,
  Settings,
  Sparkles,
  Table2,
  User,
  Workflow,
  Zap,
} from "lucide-react";

export type NavLeaf = {
  badge?: string;
  href: string;
  icon: LucideIcon;
  label: string;
};

export type NavSection = {
  items: NavLeaf[];
  label: string;
};

// Mục trên cùng, dùng riêng ngoài các nhóm.
export const NAV_TOP: NavLeaf = {
  href: "/",
  icon: LayoutGrid,
  label: "Tổng quan",
};

// Nhóm theo đúng không gian năng lực H-P-D-I của đề OLP 2026, tách khỏi
// nghiệp vụ OMS (Tier 3) để người xem thấy rõ ranh giới 3 tầng.
export const NAV_SECTIONS: NavSection[] = [
  {
    items: [
      { href: "/workspace", icon: Layers, label: "Không gian H-P-D-I" },
      { href: "/workspace/my-work", icon: ListChecks, label: "Việc của tôi [H]" },
      { href: "/workspace/notifications", icon: Bell, label: "Thông báo [H]" },
      { href: "/workspace/drive", icon: HardDrive, label: "Drive [H]" },
      { href: "/workspace/wiki", icon: BookOpen, label: "Wiki [H]" },
      { href: "/workspace/calendar", icon: CalendarDays, label: "Lịch [H]" },
      { href: "/workspace/documents", icon: FileText, label: "Tài liệu e-Office [P]" },
      { href: "/workspace/approvals", icon: Clock, label: "Hàng đợi duyệt [P]" },
      { href: "/workspace/processes", icon: Workflow, label: "Quy trình BPMN [P]" },
      { href: "/workspace/kanban", icon: Columns3, label: "Kanban công việc [P]" },
      { href: "/workspace/forms", icon: FileSpreadsheet, label: "Form designer [P]" },
      { href: "/workspace/analytics", icon: BarChart3, label: "BI và DX-Score [D]" },
      { href: "/workspace/catalog", icon: Table2, label: "Catalog và chất lượng [D]" },
      { href: "/workspace/cold-data", icon: Database, label: "Kho dữ liệu lạnh [D]" },
      { href: "/workspace/map", icon: MapPin, label: "Bản đồ phủ [D]" },
      { href: "/workspace/assistant", icon: Sparkles, label: "Trợ lý AI [I]" },
      { href: "/workspace/search", icon: Search, label: "Tìm kiếm [I]" },
      { href: "/workspace/agents", icon: Bot, label: "Agent registry [I]" },
      { href: "/workspace/ocr", icon: ScanText, label: "OCR tài liệu [I]" },
    ],
    label: "Tier 2 · H-P-D-I",
  },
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
    label: "Tier 3 · Nghiệp vụ OMS",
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

// Build workspace-only (apps/workspace) ẩn Tier 3 OMS; web đầy đủ giữ nguyên.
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
