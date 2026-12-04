// SPDX-License-Identifier: Apache-2.0
import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Clock,
  Database,
  ListChecks,
  Sparkles,
  Users,
} from "lucide-react";

export type WorkspaceGroupItem = {
  href: string;
  icon: LucideIcon;
  label: string;
};

export type WorkspaceGroup = {
  /** Id ổn định, dùng để lọc section và mở nhóm mặc định. */
  id: string;
  /** Tên nhóm chức năng hiện trên sidebar. */
  label: string;
  /** Icon nhận diện nhóm. */
  icon: LucideIcon;
  /** Màu icon; giữ chuỗi tĩnh để Tailwind quét được. */
  iconClass: string;
  items: readonly WorkspaceGroupItem[];
};

// Nhóm chức năng của Tầng 2. Sidebar và trang tổng quan đều gom theo việc
// cần làm, không chia nhóm H/P/D/I; 4 không gian H-P-D-I chỉ còn trong deck,
// kịch bản và tài liệu mapping.
export const WORKSPACE_GROUPS: readonly WorkspaceGroup[] = [
  {
    id: "ws-work",
    label: "Công việc",
    icon: Users,
    iconClass: "text-sky-600",
    items: [
      {
        href: "/workspace/my-work",
        icon: ListChecks,
        label: "Việc của tôi",
      },
      {
        href: "/workspace/approvals",
        icon: Clock,
        label: "Phê duyệt",
      },
    ],
  },
  {
    id: "ws-data",
    label: "Dữ liệu và trí tuệ",
    icon: Database,
    iconClass: "text-emerald-600",
    items: [
      {
        href: "/workspace/analytics",
        icon: BarChart3,
        label: "Phân tích",
      },
      {
        href: "/workspace/assistant",
        icon: Sparkles,
        label: "Trợ lý AI",
      },
    ],
  },
];
