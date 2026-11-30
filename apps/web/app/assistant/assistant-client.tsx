"use client";

// SPDX-License-Identifier: Apache-2.0
import { useRef, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Bell,
  Bot,
  ClipboardList,
  Database,
  ExternalLink,
  FileCheck2,
  Package,
  Send,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import type {
  ApiAssistantAnswer,
  ApiAssistantCitation,
} from "./assistant-types";

const SUGGESTIONS = [
  "Đơn nào đang quá hạn nhiều nhất?",
  "Có gì đang chờ duyệt?",
  "SKU nào sắp hết hàng?",
  "Đơn nào đang giao?",
  "Kho lạnh đang có bao nhiêu đơn?",
];

type Turn =
  | { id: number; role: "user"; text: string }
  | {
      id: number;
      role: "assistant";
      text: string;
      citations: ApiAssistantCitation[];
      mode: "ai" | "rules";
      model: string | null;
      toolsUsed: string[];
    };

interface ApiErrorBody {
  message?: unknown;
}

const CITATION_ICON: Record<
  ApiAssistantCitation["type"],
  typeof ClipboardList
> = {
  summary: ClipboardList,
  order: ClipboardList,
  approval: FileCheck2,
  recommendation: BarChart3,
  notification: Bell,
  inventory: Package,
  archive: Database,
};

const CITATION_LABEL: Record<ApiAssistantCitation["type"], string> = {
  summary: "Tổng quan",
  order: "Đơn hàng",
  approval: "Duyệt",
  recommendation: "BI",
  notification: "Thông báo",
  inventory: "Tồn kho",
  archive: "Cold data",
};

export default function AssistantClient({
  username,
  roles,
}: {
  username: string;
  roles: string[];
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const nextId = useRef(1);
  const bottomRef = useRef<HTMLDivElement>(null);

  async function ask(raw: string): Promise<void> {
    const question = raw.trim();
    if (question.length < 3) {
      setError("Câu hỏi cần ít nhất 3 ký tự.");
      return;
    }
    if (loading) {
      return;
    }
    setError("");
    setInput("");
    const history = turns
      .slice(-8)
      .map((turn) => ({ role: turn.role, content: turn.text }));
    const userId = nextId.current++;
    setTurns((current) => [
      ...current,
      { id: userId, role: "user", text: question },
    ]);
    setLoading(true);
    try {
      const response = await fetch("/api/assistant/query", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question, turns: history }),
      });
      const data = (await response.json().catch(() => null)) as
        | ApiAssistantAnswer
        | ApiErrorBody
        | null;
      if (!response.ok) {
        const apiMessage =
          data && typeof (data as ApiErrorBody).message === "string"
            ? String((data as ApiErrorBody).message)
            : null;
        const friendly =
          response.status === 403
            ? "Yêu cầu bị WAF chặn (403). Vui lòng thử diễn đạt khác hoặc tải lại trang."
            : response.status === 429
              ? "Bạn hỏi quá nhanh (429). Vui lòng thử lại sau ít phút."
              : response.status === 401
                ? "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."
                : `API trả về ${response.status}.`;
        throw new Error(apiMessage ?? friendly);
      }
      const answer = data as ApiAssistantAnswer;
      if (
        !answer ||
        typeof answer.answer !== "string" ||
        !Array.isArray(answer.citations)
      ) {
        throw new Error("API trả về dữ liệu không đúng dạng.");
      }
      setTurns((current) => [
        ...current,
        {
          id: nextId.current++,
          role: "assistant",
          text: answer.answer,
          citations: answer.citations,
          mode: answer.mode,
          model: answer.model,
          toolsUsed: Array.isArray(answer.toolsUsed)
            ? answer.toolsUsed
            : [],
        },
      ]);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Không hỏi được trợ lý.",
      );
    } finally {
      setLoading(false);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-4 py-3 text-xs text-gray-500">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck size={14} className="text-emerald-600" />
          Chỉ đọc dữ liệu · không tự duyệt/giao hàng
        </span>
        <span>
          {username} · {roles.join(" · ")}
        </span>
      </div>

      <div className="flex flex-col gap-3">
        {turns.length === 0 ? (
          <div className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-5">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-red-50 text-red-700">
                <Sparkles size={18} />
              </span>
              <div>
                <p className="text-sm font-semibold text-gray-900">
                  Hỏi trợ lý điều hành
                </p>
                <p className="text-xs text-gray-500">
                  Trả lời từ task, approval, BI, tồn kho, notification và cold
                  data trong phạm vi vai của bạn.
                </p>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => void ask(suggestion)}
                  className="rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-left text-sm text-gray-700 hover:border-red-200 hover:bg-red-50 hover:text-red-800"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {turns.map((turn) =>
          turn.role === "user" ? (
            <div key={turn.id} className="flex justify-end">
              <div className="flex max-w-[85%] items-start gap-2 rounded-lg bg-red-700 px-4 py-3 text-sm text-white">
                <User size={16} className="mt-0.5 shrink-0" />
                <p className="whitespace-pre-wrap">{turn.text}</p>
              </div>
            </div>
          ) : (
            <div key={turn.id} className="flex justify-start">
              <div className="flex w-full max-w-[92%] flex-col gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gray-100 text-gray-700">
                    <Bot size={15} />
                  </span>
                  <span className="text-sm font-medium text-gray-900">
                    Trợ lý
                  </span>
                  <span
                    className={
                      turn.mode === "ai"
                        ? "rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-800"
                        : "rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
                    }
                  >
                    {turn.mode === "ai" ? "AI" : "Luật"}
                  </span>
                  {turn.model ? (
                    <span className="text-[11px] text-gray-400">
                      {turn.model}
                    </span>
                  ) : null}
                </div>
                {turn.toolsUsed.length > 0 ? (
                  <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-gray-500">
                    Đã tra:
                    {turn.toolsUsed.map((tool) => (
                      <span
                        key={tool}
                        className="rounded bg-gray-100 px-1.5 py-0.5 font-medium text-gray-700"
                      >
                        {tool}
                      </span>
                    ))}
                  </p>
                ) : null}
                <p className="whitespace-pre-wrap text-sm leading-6 text-gray-800">
                  {turn.text}
                </p>
                {turn.citations.length > 0 ? (
                  <div className="flex flex-wrap gap-2 border-t border-gray-100 pt-3">
                    {turn.citations.map((citation) => {
                      const Icon = CITATION_ICON[citation.type] ?? ClipboardList;
                      return (
                        <Link
                          key={citation.id}
                          href={citation.href}
                          className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs text-gray-700 hover:border-red-200 hover:bg-red-50 hover:text-red-800"
                        >
                          <Icon size={13} className="shrink-0" />
                          <span className="truncate">
                            {CITATION_LABEL[citation.type]}: {citation.label}
                          </span>
                          <ExternalLink size={11} className="shrink-0" />
                        </Link>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            </div>
          ),
        )}

        {loading ? (
          <div className="flex items-center gap-2 px-2 text-sm text-gray-500">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-red-700" />
            Đang tra dữ liệu và tổng hợp...
          </div>
        ) : null}
        <div ref={bottomRef} />
      </div>

      {error !== "" ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      ) : null}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void ask(input);
        }}
        className="flex items-end gap-2 rounded-lg border border-gray-200 bg-white p-2"
      >
        <textarea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void ask(input);
            }
          }}
          rows={2}
          maxLength={500}
          placeholder="Ví dụ: Đơn nào quá hạn? Có gì chờ duyệt? SKU nào sắp hết?"
          className="min-h-[44px] flex-1 resize-none rounded-md border-0 px-3 py-2 text-sm text-gray-900 outline-none"
        />
        <button
          type="submit"
          disabled={loading || input.trim().length < 3}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md bg-red-700 px-3 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50"
        >
          <Send size={15} />
          Hỏi
        </button>
      </form>
    </div>
  );
}
