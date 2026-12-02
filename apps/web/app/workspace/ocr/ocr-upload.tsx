"use client";

// SPDX-License-Identifier: Apache-2.0
import { useState } from "react";

interface OcrResult {
  text: string;
  language: string;
  pages: number;
  durationMs: number;
}

export function OcrUpload() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OcrResult | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/ocr", {
        method: "POST",
        body: form,
      });
      const data = (await response.json().catch(() => null)) as
        | OcrResult
        | { message?: unknown }
        | null;
      if (!response.ok) {
        const message =
          data && typeof data === "object" && "message" in data
            ? (data as { message?: unknown }).message
            : undefined;
        setError(
          typeof message === "string"
            ? message
            : `OCR lỗi ${response.status}.`,
        );
        return;
      }
      setResult(data as OcrResult);
    } catch {
      setError("Không gọi được API OCR.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        onSubmit={submit}
        className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4"
      >
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-medium text-gray-600">
          Ảnh/PDF cần OCR (tối đa 10MB)
          <input
            type="file"
            name="file"
            required
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? "Đang OCR..." : "Chạy OCR"}
        </button>
      </form>

      {error ? (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      {result ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
            <span>
              {result.pages} trang · {result.language} · {result.durationMs}ms
            </span>
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(result.text)}
              className="rounded border border-slate-300 px-2 py-1 font-medium text-gray-700"
            >
              Copy
            </button>
          </div>
          <pre className="mt-3 max-h-[480px] overflow-auto whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-sm leading-6 text-gray-800">
            {result.text || "(không nhận dạng được chữ)"}
          </pre>
        </section>
      ) : null}
    </div>
  );
}
