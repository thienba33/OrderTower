// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { redirect } from "next/navigation";
import { Download, FileText, HardDrive } from "lucide-react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { apiFetch } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { canAccessScreen } from "@/lib/roles";
import { DriveUpload } from "./drive-upload";

interface FileItem {
  id: string;
  documentId: string;
  version: number;
  isCurrent: boolean;
  kind: string;
  title: string | null;
  originalName: string;
  mime: string;
  size: number;
  status: string;
  orderId: string | null;
  createdAt: string;
}

async function fetchFiles(): Promise<FileItem[]> {
  try {
    const response = await apiFetch("/files?includeDeleted=false");
    if (!response.ok) {
      return [];
    }
    return (await response.json()) as FileItem[];
  } catch {
    return [];
  }
}

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default async function DrivePage() {
  const session = await getSession();
  if (!session) {
    redirect("/api/auth/login");
  }
  if (!canAccessScreen("/workspace/drive", session.roles)) {
    return <AccessDenied roles={session.roles} screenLabel="Drive" />;
  }
  const files = await fetchFiles();
  const latest = files.filter((file) => file.isCurrent);
  const totalBytes = latest.reduce((sum, file) => sum + file.size, 0);

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-gray-900">
          <HardDrive size={20} className="text-red-700" aria-hidden="true" />
          Drive tài liệu
        </h1>
        <p className="text-sm text-gray-600">
          Kho tệp dùng chung của workspace: upload, phiên bản, tải xuống và
          kiểm dịch ClamAV. Bản cũ vẫn được giữ để đối chiếu.
        </p>
        <p className="text-xs text-gray-500">
          {latest.length} tài liệu hiện hành · {formatSize(totalBytes)} ·{" "}
          {files.length - latest.length} phiên bản cũ
        </p>
      </header>

      <DriveUpload />

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2">Tài liệu</th>
              <th className="px-4 py-2">Loại</th>
              <th className="px-4 py-2">Đơn</th>
              <th className="px-4 py-2">Phiên bản</th>
              <th className="px-4 py-2">Kích thước</th>
              <th className="px-4 py-2">Trạng thái</th>
              <th className="px-4 py-2 text-right">Tải</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {files.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-gray-500">
                  Chưa có tệp nào trong drive.
                </td>
              </tr>
            ) : (
              files.map((file) => (
                <tr key={file.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2">
                    <div className="flex items-center gap-2">
                      <FileText size={16} className="text-slate-400" />
                      <div>
                        <div className="font-medium text-gray-900">
                          {file.title ?? file.originalName}
                        </div>
                        <div className="text-xs text-gray-500">
                          {file.id} · {file.mime}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-2 text-gray-600">{file.kind}</td>
                  <td className="px-4 py-2 text-gray-600">
                    {file.orderId ? (
                      <Link
                        href={`/orders/${encodeURIComponent(file.orderId)}`}
                        className="text-red-700 hover:underline"
                      >
                        {file.orderId}
                      </Link>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td className="px-4 py-2 text-gray-600">
                    v{file.version}
                    {file.isCurrent ? (
                      <span className="ml-2 rounded bg-green-soft px-1.5 py-0.5 text-[10px] font-semibold text-green-700">
                        current
                      </span>
                    ) : (
                      <span className="ml-2 text-[10px] text-slate-400">cũ</span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-gray-600">
                    {formatSize(file.size)}
                  </td>
                  <td className="px-4 py-2 text-gray-600">{file.status}</td>
                  <td className="px-4 py-2 text-right">
                    <a
                      href={`/api/files/${encodeURIComponent(file.id)}/content`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline"
                    >
                      <Download size={14} /> Tải
                    </a>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
