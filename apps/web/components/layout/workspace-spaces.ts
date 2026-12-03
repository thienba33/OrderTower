// SPDX-License-Identifier: Apache-2.0
import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  CalendarDays,
  Clock,
  Columns3,
  Database,
  FileSpreadsheet,
  FileText,
  HardDrive,
  ListChecks,
  MapPin,
  ScanText,
  Search,
  Sparkles,
  Table2,
  Users,
  Workflow,
} from "lucide-react";

export type WorkspaceSpaceCode = "H" | "P" | "D" | "I";

export type WorkspaceSpaceItem = {
  href: string;
  icon: LucideIcon;
  label: string;
};

export type WorkspaceSpace = {
  /** Mã không gian năng lực H-P-D-I. */
  code: WorkspaceSpaceCode;
  /** Tên đầy đủ dùng trong sidebar. */
  title: string;
  /** Icon nhận diện nhóm. */
  icon: LucideIcon;
  /** Màu icon; giữ chuỗi tĩnh để Tailwind quét được. */
  iconClass: string;
  items: readonly WorkspaceSpaceItem[];
};

// Bốn không gian năng lực của Tầng 2. Thứ tự H → P → D → I cố định để
// sidebar luôn khớp với khung DX-OS trong đề bài.
export const WORKSPACE_SPACES: readonly WorkspaceSpace[] = [
  {
    code: "H",
    title: "Con người số",
    icon: Users,
    iconClass: "text-sky-600",
    items: [
      { href: "/workspace/my-work", icon: ListChecks, label: "Việc của tôi" },
      { href: "/workspace/notifications", icon: Bell, label: "Thông báo" },
      { href: "/workspace/drive", icon: HardDrive, label: "Drive" },
      { href: "/workspace/wiki", icon: BookOpen, label: "Wiki" },
      { href: "/workspace/calendar", icon: CalendarDays, label: "Lịch" },
    ],
  },
  {
    code: "P",
    title: "Quy trình số",
    icon: Workflow,
    iconClass: "text-violet-600",
    items: [
      { href: "/workspace/documents", icon: FileText, label: "Tài liệu" },
      { href: "/workspace/approvals", icon: Clock, label: "Phê duyệt" },
      { href: "/workspace/processes", icon: Workflow, label: "Quy trình" },
      { href: "/workspace/kanban", icon: Columns3, label: "Kanban" },
      { href: "/workspace/forms", icon: FileSpreadsheet, label: "Form" },
    ],
  },
  {
    code: "D",
    title: "Dữ liệu số",
    icon: Database,
    iconClass: "text-emerald-600",
    items: [
      { href: "/workspace/analytics", icon: BarChart3, label: "Phân tích" },
      { href: "/workspace/catalog", icon: Table2, label: "Catalog" },
      { href: "/workspace/cold-data", icon: Database, label: "Dữ liệu lạnh" },
      { href: "/workspace/map", icon: MapPin, label: "Bản đồ" },
    ],
  },
  {
    code: "I",
    title: "Trí tuệ số",
    icon: Sparkles,
    iconClass: "text-amber-600",
    items: [
      { href: "/workspace/assistant", icon: Sparkles, label: "Trợ lý AI" },
      { href: "/workspace/search", icon: Search, label: "Tìm kiếm" },
      { href: "/workspace/agents", icon: Bot, label: "Agent" },
      { href: "/workspace/ocr", icon: ScanText, label: "OCR" },
    ],
  },
];
