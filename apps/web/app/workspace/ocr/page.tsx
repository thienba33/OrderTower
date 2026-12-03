// SPDX-License-Identifier: Apache-2.0
import { redirect } from "next/navigation";
import { ScanText } from "lucide-react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";
import { OcrUpload } from "./ocr-upload";

export default async function OcrPage() {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }
  if (!canAccessScreen("/workspace/ocr", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="OCR" />;
  }

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="flex items-center gap-2 text-xl font-semibold text-gray-900">
          <ScanText size={20} className="text-red-700" aria-hidden="true" />
          OCR tài liệu
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          Tải ảnh/PDF scan để trích xuất chữ bằng tesseract (vie+eng). Kết quả
          chỉ hiển thị trong phiên hiện tại; không lưu nội dung vào DB.
        </p>
      </header>
      <OcrUpload />
    </div>
  );
}
