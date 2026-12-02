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
  /** Nhãn ngắn trên thanh tab. */
  label: string;
  /** Tên đầy đủ dùng trong sidebar. */
  title: string;
  description: string;
  icon: LucideIcon;
  /** Màu badge của mã không gian; giữ chuỗi tĩnh để Tailwind quét được. */
  badgeClass: string;
  /** Chấm màu nhỏ cạnh tiêu đề nhóm trong sidebar. */
  dotClass: string;
  items: readonly WorkspaceSpaceItem[];
};

// Bốn không gian năng lực của Tầng 2. Thứ tự H → P → D → I cố định để
// thanh tab và sidebar luôn khớp với khung DX-OS trong đề bài.
export const WORKSPACE_SPACES: readonly WorkspaceSpace[] = [
  {
    code: "H",
    label: "Con người",
    title: "Con người số",
    description: "Việc của tôi, thông báo, drive, wiki và lịch làm việc.",
    icon: Users,
    badgeClass: "bg-sky-100 text-sky-700",
    dotClass: "bg-sky-500",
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
    label: "Quy trình",
    title: "Quy trình số",
    description: "Tài liệu, phê duyệt, BPMN, Kanban và biểu mẫu.",
    icon: Workflow,
    badgeClass: "bg-violet-100 text-violet-700",
    dotClass: "bg-violet-500",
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
    label: "Dữ liệu",
    title: "Dữ liệu số",
    description: "BI, DX-Score, catalog, dữ liệu lạnh và bản đồ.",
    icon: Database,
    badgeClass: "bg-emerald-100 text-emerald-700",
    dotClass: "bg-emerald-500",
    items: [
      { href: "/workspace/analytics", icon: BarChart3, label: "Phân tích" },
      { href: "/workspace/catalog", icon: Table2, label: "Catalog" },
      { href: "/workspace/cold-data", icon: Database, label: "Dữ liệu lạnh" },
      { href: "/workspace/map", icon: MapPin, label: "Bản đồ" },
    ],
  },
  {
    code: "I",
    label: "Trí tuệ",
    title: "Trí tuệ số",
    description: "Trợ lý AI, tìm kiếm, agent và OCR tài liệu.",
    icon: Sparkles,
    badgeClass: "bg-amber-100 text-amber-700",
    dotClass: "bg-amber-500",
    items: [
      { href: "/workspace/assistant", icon: Sparkles, label: "Trợ lý AI" },
      { href: "/workspace/search", icon: Search, label: "Tìm kiếm" },
      { href: "/workspace/agents", icon: Bot, label: "Agent" },
      { href: "/workspace/ocr", icon: ScanText, label: "OCR" },
    ],
  },
];

/** Toàn bộ màn của Tầng 2, gồm trang tổng quan. */
export function workspaceHrefs(): string[] {
  const hrefs = ["/workspace"];
  for (const space of WORKSPACE_SPACES) {
    for (const item of space.items) {
      hrefs.push(item.href);
    }
  }
  return hrefs;
}
