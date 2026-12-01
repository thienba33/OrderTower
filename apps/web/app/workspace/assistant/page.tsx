// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";
import { AccessDenied } from "@/components/layout/AccessDenied";
import AssistantChat from "@/components/assistant/AssistantChat";

export default async function AssistantPage() {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }
  if (!canAccessScreen("/workspace/assistant", session.roles)) {
    return (
      <AccessDenied roles={session.roles} screenLabel="Trợ lý AI" />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Trợ lý AI</h1>
        <p className="mt-1 text-sm text-gray-600">
          Hỏi nhanh về đơn hàng, SLA, duyệt, tồn kho và cold data. Câu trả lời
          chỉ đọc dữ liệu, có citation và không tự thực hiện hành động.
        </p>
      </div>
      <AssistantChat
        username={session.username}
        roles={session.roles}
      />
      <p className="text-xs text-gray-500">
        Dữ liệu chỉ trong phạm vi vai của bạn. Không nhập số điện thoại, địa
        chỉ đầy đủ hoặc thông tin khách hàng vào câu hỏi.{" "}
        <Link href="/" className="font-medium text-red-700 underline">
          Về tổng quan
        </Link>
      </p>
    </div>
  );
}
