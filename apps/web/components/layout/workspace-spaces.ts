// SPDX-License-Identifier: Apache-2.0
import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Bell,
  Clock,
  Database,
  FileText,
  ListChecks,
  MapPin,
  ScanText,
  Sparkles,
  Users,
  Workflow,
} from "lucide-react";

export type WorkspaceGroupItem = {
  href: string;
  icon: LucideIcon;
  label: string;
  /** Mô tả ngắn, chỉ hiện ở tooltip (title) trên sidebar. */
  description: string;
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

// Nhóm chức năng của Tầng 2 (không gian số H-P-D-I). Sidebar gom theo việc
// cần làm, không chia nhóm H/P/D/I nữa; 4 không gian vẫn đọc được ở trang
// tổng quan /workspace.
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
        description: "Hợp nhất việc được giao, duyệt, ticket, thông báo.",
      },
      {
        href: "/workspace/notifications",
        icon: Bell,
        label: "Thông báo",
        description: "Hộp thư theo vai, đánh dấu đã đọc.",
      },
      {
        href: "/workspace/approvals",
        icon: Clock,
        label: "Phê duyệt",
        description: "Duyệt/từ chối các điểm nhạy cảm trong luồng đơn.",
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
        description: "Dự báo, bất thường, đề xuất và điểm H-P-D-I.",
      },
      {
        href: "/workspace/map",
        icon: MapPin,
        label: "Bản đồ",
        description: "Tổng hợp đơn theo tỉnh/phường và vị trí đội xe.",
      },
      {
        href: "/workspace/assistant",
        icon: Sparkles,
        label: "Trợ lý AI",
        description: "Hỏi đáp dữ liệu vận hành, tool catalog và citation.",
      },
      {
        href: "/workspace/ocr",
        icon: ScanText,
        label: "OCR",
        description: "Tải ảnh/PDF scan để trích xuất chữ.",
      },
    ],
  },
  {
    id: "ws-docs",
    label: "Tài liệu và quy trình",
    icon: Workflow,
    iconClass: "text-violet-600",
    items: [
      {
        href: "/workspace/documents",
        icon: FileText,
        label: "Tài liệu",
        description: "Upload, quét mã độc, trình duyệt và theo dõi tài liệu.",
      },
      {
        href: "/workspace/processes",
        icon: Workflow,
        label: "Quy trình",
        description: "Xem luồng active, tải BPMN 2.0 và đối chiếu trạng thái.",
      },
    ],
  },
];
