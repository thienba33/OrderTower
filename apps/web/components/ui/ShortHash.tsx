"use client";

// SPDX-License-Identifier: Apache-2.0
import { useState } from "react";
import { Check, Copy } from "lucide-react";

/**
 * Hiển thị mã băm SHA-256 rút gọn dạng đầu...cuối kèm nút sao chép.
 */
export function ShortHash({ hash }: { hash: string }) {
  const [copied, setCopied] = useState(false);

  if (!hash) {
    return <span className="text-xs text-slate-400">-</span>;
  }

  const short =
    hash.length > 18 ? `${hash.slice(0, 8)}…${hash.slice(-8)}` : hash;

  const copyHash = async () => {
    try {
      await navigator.clipboard.writeText(hash);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Trình duyệt không cho truy cập clipboard thì bỏ qua.
    }
  };

  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-700 tabular-nums">
      <span title={hash}>{short}</span>
      <button
        type="button"
        onClick={() => void copyHash()}
        aria-label={copied ? "Đã sao chép mã băm" : "Sao chép mã băm"}
        title={copied ? "Đã sao chép" : "Sao chép đầy đủ"}
        className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
      >
        {copied ? (
          <Check size={12} className="text-emerald-600" />
        ) : (
          <Copy size={12} />
        )}
      </button>
    </span>
  );
}
