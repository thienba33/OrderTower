// SPDX-License-Identifier: Apache-2.0
import { redirect } from "next/navigation";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";
import DocumentsClient from "./documents-client";
import type { DocumentApproval, DocumentFile } from "./documents-client";

async function fetchList<T>(path: string): Promise<T[]> {
  try {
    const response = await apiFetch(path);
    if (!response.ok) {
      return [];
    }
    const data: unknown = await response.json();
    return Array.isArray(data) ? (data as T[]) : [];
  } catch {
    return [];
  }
}

export default async function DocumentsPage() {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }
  if (!canAccessScreen("/workspace/documents", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Tài liệu e-Office" />;
  }

  const [files, approvals] = await Promise.all([
    fetchList<DocumentFile>("/files?kind=document"),
    fetchList<DocumentApproval>("/approvals?type=document.publish"),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-2xl font-semibold text-gray-900">
          Tài liệu e-Office
        </h1>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-gray-600">
          Năng lực Tier 2 dùng chung: upload tài liệu → ClamAV → lưu SeaweedFS →
          trình duyệt qua core approval → theo dõi trạng thái. Đây là luồng
          mẫu để bất kỳ ứng dụng Tier 3 nào cắm vào.
        </p>
      </header>

      <DocumentsClient
        initialFiles={files}
        initialApprovals={approvals}
        canSubmit={canAccessScreen("/workspace/approvals", session.roles)}
      />
    </div>
  );
}
