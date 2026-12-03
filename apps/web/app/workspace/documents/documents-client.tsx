"use client";

// SPDX-License-Identifier: Apache-2.0
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock3,
  Download,
  FileText,
  RefreshCw,
  Send,
  ShieldAlert,
  Upload,
} from "lucide-react";

export interface DocumentFile {
  id: string;
  originalName: string;
  title: string | null;
  category: string | null;
  mime: string;
  size: number;
  status: string;
  scanNote: string | null;
  createdAt: string;
}

export interface DocumentApproval {
  id: string;
  type: string;
  subjectId: string;
  reason: string;
  status: string;
  requestedBy: string;
  requestedAt: string;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

const STATUS_LABEL: Record<string, string> = {
  clean: "Đã quét sạch",
  pending: "Chờ quét",
  infected: "Nhiễm mã độc",
  deleted: "Đã xóa",
};

const APPROVAL_LABEL: Record<string, string> = {
  pending: "Chờ duyệt",
  approved: "Đã duyệt",
  rejected: "Từ chối",
};

export default function DocumentsClient({
  initialFiles,
  initialApprovals,
  canSubmit,
}: {
  initialFiles: DocumentFile[];
  initialApprovals: DocumentApproval[];
  canSubmit: boolean;
}) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Hợp đồng");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const approvalByFile = useMemo(() => {
    const map = new Map<string, DocumentApproval>();
    for (const approval of initialApprovals) {
      const current = map.get(approval.subjectId);
      if (!current || approval.requestedAt > current.requestedAt) {
        map.set(approval.subjectId, approval);
      }
    }
    return map;
  }, [initialApprovals]);

  const upload = async () => {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    const form = new FormData();
    form.append("file", file);
    form.append("kind", "document");
    if (title.trim()) form.append("title", title.trim());
    if (category.trim()) form.append("category", category.trim());
    try {
      const response = await fetch("/api/files", { method: "POST", body: form });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const detail = (body as { message?: unknown } | null)?.message;
        setError(
          typeof detail === "string" ? detail : `Upload lỗi ${response.status}.`,
        );
        return;
      }
      setMessage("Đã upload và quét mã độc. Tài liệu xuất hiện trong danh sách.");
      setFile(null);
      setTitle("");
      router.refresh();
    } catch {
      setError("Không gọi được API upload.");
    } finally {
      setBusy(false);
    }
  };

  const submitApproval = async (document: DocumentFile) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/approvals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          type: "document.publish",
          subjectId: document.id,
          reason: `Trình duyệt tài liệu ${document.title ?? document.originalName}`,
        }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const detail = (body as { message?: unknown } | null)?.message;
        setError(
          typeof detail === "string"
            ? detail
            : `Gửi duyệt lỗi ${response.status}.`,
        );
        return;
      }
      setMessage("Đã tạo yêu cầu duyệt tài liệu.");
      router.refresh();
    } catch {
      setError("Không gọi được API phê duyệt.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <Upload size={17} className="text-red-700" aria-hidden="true" />
          <h2 className="text-base font-semibold text-gray-900">
            Tải tài liệu lên e-Office
          </h2>
        </div>
        <p className="mt-1 text-sm text-gray-600">
          Tệp được ClamAV quét trước khi lưu SeaweedFS; metadata và trạng thái
          duyệt lấy từ API Tier 1.
        </p>

        <div className="mt-4 grid gap-3 md:grid-cols-[1fr_1fr_1fr_auto]">
          <input
            type="file"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.png,.jpg,.jpeg"
            aria-label="Chọn tệp tài liệu"
            className="h-10 w-full rounded-md border border-gray-300 px-2 text-sm text-gray-700 file:mr-3 file:h-8 file:rounded file:border-0 file:bg-slate-100 file:px-2 file:text-xs"
          />
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Tiêu đề (tùy chọn)"
            aria-label="Tiêu đề tài liệu"
            className="h-10 rounded-md border border-gray-300 px-3 text-sm text-gray-900"
          />
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            aria-label="Loại tài liệu"
            className="h-10 rounded-md border border-gray-300 bg-white px-3 text-sm text-gray-900"
          >
            <option>Hợp đồng</option>
            <option>Hóa đơn</option>
            <option>Biên bản</option>
            <option>Chứng từ</option>
            <option>Khác</option>
          </select>
          <button
            type="button"
            onClick={() => void upload()}
            disabled={!file || busy}
            className="flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Upload size={15} aria-hidden="true" />
            {busy ? "Đang xử lý..." : "Tải lên"}
          </button>
        </div>

        {message ? (
          <p className="mt-3 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
            {message}
          </p>
        ) : null}
        {error ? (
          <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        ) : null}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900">
              <FileText size={16} className="text-slate-700" aria-hidden="true" />
              Tài liệu ({initialFiles.length})
            </h2>
            <p className="mt-1 text-xs text-gray-500">
              Tài liệu sạch mới được gửi duyệt. Người duyệt xử lý ở Hàng đợi
              duyệt.
            </p>
          </div>
          <div className="flex gap-2">
            <Link
              href="/workspace/approvals"
              className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Mở hàng đợi duyệt
            </Link>
            <button
              type="button"
              onClick={() => router.refresh()}
              className="flex items-center gap-1 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw size={13} aria-hidden="true" /> Làm mới
            </button>
          </div>
        </div>

        {initialFiles.length === 0 ? (
          <p className="px-5 py-8 text-sm text-gray-500">
            Chưa có tài liệu. Tải lên tệp đầu tiên ở phía trên.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Tài liệu</th>
                  <th className="px-5 py-3 font-medium">Kích thước</th>
                  <th className="px-5 py-3 font-medium">Kiểm dịch</th>
                  <th className="px-5 py-3 font-medium">Duyệt</th>
                  <th className="px-5 py-3 font-medium">Thời điểm</th>
                  <th className="px-5 py-3 text-right font-medium">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {initialFiles.map((document) => {
                  const approval = approvalByFile.get(document.id);
                  const approvalLabel = approval
                    ? APPROVAL_LABEL[approval.status] ?? approval.status
                    : "Chưa gửi";
                  const canSend =
                    canSubmit &&
                    document.status === "clean" &&
                    (!approval ||
                      approval.status === "rejected");
                  return (
                    <tr key={document.id} className="align-top">
                      <td className="px-5 py-3">
                        <div className="font-medium text-gray-900">
                          {document.title ?? document.originalName}
                        </div>
                        <div className="text-xs text-gray-500">
                          {document.originalName}
                          {document.category ? ` · ${document.category}` : ""}
                        </div>
                      </td>
                      <td className="px-5 py-3 text-xs text-gray-600">
                        {formatSize(document.size)}
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={
                            document.status === "clean"
                              ? "inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-1 text-xs font-medium text-green-700"
                              : document.status === "infected"
                                ? "inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-1 text-xs font-medium text-red-700"
                                : "inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700"
                          }
                          title={document.scanNote ?? undefined}
                        >
                          {document.status === "clean" ? (
                            <CheckCircle2 size={12} aria-hidden="true" />
                          ) : document.status === "infected" ? (
                            <ShieldAlert size={12} aria-hidden="true" />
                          ) : (
                            <Clock3 size={12} aria-hidden="true" />
                          )}
                          {STATUS_LABEL[document.status] ?? document.status}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-xs">
                        <div className="font-medium text-gray-700">
                          {approvalLabel}
                        </div>
                        {approval ? (
                          <div className="text-gray-500">
                            {approval.requestedBy}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-5 py-3 text-xs text-gray-600">
                        {formatTime(document.createdAt)}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex flex-wrap justify-end gap-2">
                          <a
                            href={`/api/files/${encodeURIComponent(document.id)}/content`}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Download size={12} aria-hidden="true" /> Tải
                          </a>
                          {canSend ? (
                            <button
                              type="button"
                              onClick={() => void submitApproval(document)}
                              disabled={busy}
                              className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                            >
                              <Send size={12} aria-hidden="true" /> Gửi duyệt
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
