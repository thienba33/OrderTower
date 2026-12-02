"use client";

// SPDX-License-Identifier: Apache-2.0
import { useState } from "react";

const KINDS = [
  { value: "document", label: "Tài liệu" },
  { value: "attachment", label: "Đính kèm" },
  { value: "proof_photo", label: "Ảnh bằng chứng" },
  { value: "invoice", label: "Hóa đơn" },
];

export function DriveUpload() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/files", {
        method: "POST",
        body: form,
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          message?: unknown;
        } | null;
        setError(
          typeof data?.message === "string"
            ? data.message
            : `Upload lỗi ${response.status}.`,
        );
        return;
      }
      window.location.reload();
    } catch {
      setError("Không gọi được API upload.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4"
    >
      <div className="text-sm font-semibold text-gray-900">Tải tệp lên drive</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs font-medium text-gray-600">
          Tệp
          <input
            type="file"
            name="file"
            required
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-gray-600">
          Loại
          <select
            name="kind"
            defaultValue="document"
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
          >
            {KINDS.map((kind) => (
              <option key={kind.value} value={kind.value}>
                {kind.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-gray-600">
          Mã đơn (tùy chọn)
          <input
            name="orderId"
            placeholder="DH-1001"
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-gray-600">
          Tiêu đề (tùy chọn)
          <input
            name="title"
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
          />
        </label>
      </div>
      {error ? <p className="text-xs text-red-700">{error}</p> : null}
      <button
        type="submit"
        disabled={busy}
        className="self-start rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
      >
        {busy ? "Đang tải..." : "Upload"}
      </button>
    </form>
  );
}
