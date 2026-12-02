// SPDX-License-Identifier: Apache-2.0
import { redirect } from "next/navigation";
import { BookOpen } from "lucide-react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";
import { WikiClient, type WikiArticle } from "./wiki-client";

const ARTICLES: WikiArticle[] = [
  {
    id: "workspace",
    title: "Workspace H-P-D-I là gì?",
    tags: ["workspace", "kiến trúc"],
    summary:
      "Tier 2 gom bốn không gian H (con người), P (quy trình), D (dữ liệu), I (trí tuệ) trên nền Tier 1 headless.",
    body:
      "Workspace là lớp trải nghiệm của DX-OS: người dùng vào một nơi để xem việc, duyệt, tài liệu, dữ liệu và trợ lý AI. Nghiệp vụ OMS nằm ở Tier 3 và được mở như ứng dụng cắm-rút.\n\nMenu H-P-D-I tách khỏi menu OMS để thấy rõ ranh giới 3 tầng. Các trang đều gọi API thật qua APISIX/WAF, không gọi thẳng database.",
  },
  {
    id: "flagship",
    title: "Luồng flagship e-Office",
    tags: ["e-office", "audit", "notification"],
    summary:
      "Upload tài liệu → ClamAV → yêu cầu duyệt → thông báo → audit → AI/lineage.",
    body:
      "Vào Tài liệu e-Office, chọn tệp và upload. API kiểm dịch bằng ClamAV, lưu metadata + SHA-256 và object trên SeaweedFS.\n\nSau khi tạo yêu cầu duyệt, người duyệt thấy mục trong Hàng đợi duyệt và nhận thông báo. Mọi bước ghi audit nối chuỗi hash; dashboard D đọc lại lineage và cold data để đối chiếu.",
  },
  {
    id: "security",
    title: "Bảo mật và PII",
    tags: ["security", "pii", "rls"],
    summary:
      "SSO Keycloak, RBAC, RLS tenant, audit WORM, PII mask ở public tracking và audit đổi địa chỉ.",
    body:
      "Token nằm trong cookie httpOnly; API kiểm chữ ký JWKS và vai trò. Dữ liệu tenant được lọc bằng RLS. Public tracking chỉ trả tỉnh/quận/phường, không trả số nhà hay chuỗi địa chỉ thô.\n\nKhông nhập số điện thoại/địa chỉ đầy đủ vào câu hỏi trợ lý AI. Khi cần kiểm tra, dùng mã đơn và tra cứu có kiểm soát.",
  },
  {
    id: "demo",
    title: "Kịch bản demo 15 phút",
    tags: ["demo", "runbook"],
    summary:
      "Đăng nhập → workspace → tài liệu → duyệt → thông báo → BI/lineage → trợ lý AI.",
    body:
      "1. Đăng nhập bằng tài khoản demo.dispatcher hoặc demo.manager.\n2. Mở Workspace, xem Việc của tôi và thông báo.\n3. Upload một tệp PDF/PNG trong Tài liệu e-Office, tạo yêu cầu duyệt.\n4. Chuyển sang tài khoản quản lý để duyệt; kiểm tra thông báo và audit.\n5. Mở Phân tích để xem BI, DX-Score, lineage; mở Trợ lý AI hỏi một câu có citation.\n6. Kết luận bằng kiến trúc 3 tầng và các rào chắn bảo mật.",
  },
];

export default async function WikiPage() {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }
  if (!canAccessScreen("/workspace/wiki", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Wiki" />;
  }

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="flex items-center gap-2 text-xl font-semibold text-gray-900">
          <BookOpen size={20} className="text-red-700" aria-hidden="true" />
          Wiki tri thức
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          Bài viết ngắn về kiến trúc, luồng flagship, bảo mật và kịch bản demo.
          Tìm kiếm theo tiêu đề, tag hoặc nội dung.
        </p>
      </header>
      <WikiClient articles={ARTICLES} />
    </div>
  );
}
