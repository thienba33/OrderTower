"use client";

// SPDX-License-Identifier: Apache-2.0
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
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
  Truck,
  User,
} from "lucide-react";
import type {
  ApiAssistantAnswer,
  ApiAssistantCitation,
  ApiAssistantConversation,
  ApiAssistantDraft,
  ApiAssistantOrderCancelDraft,
  ApiAssistantRestockDraft,
} from "./assistant-types";

const SUGGESTIONS = [
  "Đơn nào đang quá hạn nhiều nhất?",
  "Có gì đang chờ duyệt?",
  "SKU nào sắp hết hàng?",
  "Kho còn bao nhiêu CK-03?",
  "Đội xe có bao nhiêu người?",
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
      drafts: ApiAssistantDraft[];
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
  fleet: Truck,
};

const CITATION_LABEL: Record<ApiAssistantCitation["type"], string> = {
  summary: "Tổng quan",
  order: "Đơn hàng",
  approval: "Duyệt",
  recommendation: "BI",
  notification: "Thông báo",
  inventory: "Tồn kho",
  archive: "Cold data",
  fleet: "Đội xe",
};

const CONVERSATION_KEY = "ordertower.assistant.conversationId";

function draftStatusLabel(status: ApiAssistantDraft["status"]): string {
  if (status === "draft") {
    return "chờ xác nhận";
  }
  if (status === "applied") {
    return "đã áp dụng";
  }
  if (status === "cancelled") {
    return "đã huỷ";
  }
  return "hết hạn";
}

function DraftActions({
  busy,
  confirmLabel,
  tone,
  onConfirm,
  onCancel,
}: {
  busy: boolean;
  confirmLabel: string;
  tone: "emerald" | "red";
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const confirmClass =
    tone === "red"
      ? "bg-red-700 hover:bg-red-800"
      : "bg-emerald-700 hover:bg-emerald-800";
  const cancelClass =
    tone === "red"
      ? "border-red-300 text-red-900 hover:bg-red-100"
      : "border-amber-300 text-amber-900 hover:bg-amber-100";
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={onConfirm}
        className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium text-white disabled:opacity-50 ${confirmClass}`}
      >
        {confirmLabel}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={onCancel}
        className={`rounded-md border bg-white px-2.5 py-1.5 text-[11px] font-medium disabled:opacity-50 ${cancelClass}`}
      >
        Huỷ đề xuất
      </button>
    </div>
  );
}

function RestockDraftCard({
  draft,
  busy,
  onConfirm,
  onCancel,
}: {
  draft: ApiAssistantRestockDraft;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
      <p className="font-semibold">
        Đề xuất nhập kho · {draftStatusLabel(draft.status)}
      </p>
      <p className="mt-1">
        {draft.sku} · {draft.name} · +{draft.quantity} {draft.unit}
      </p>
      <p className="text-amber-800">
        Tồn hiện tại: {draft.currentStock}
        {draft.reason ? ` · Lý do: ${draft.reason}` : ""}
      </p>
      {draft.status === "applied" &&
      typeof draft.stockAfter === "number" ? (
        <p className="text-emerald-700">
          Đã nhập kho; tồn sau: {draft.stockAfter}.
        </p>
      ) : null}
      {draft.status === "draft" ? (
        <DraftActions
          busy={busy}
          confirmLabel="Xác nhận nhập kho"
          tone="emerald"
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
      ) : null}
    </div>
  );
}

function OrderCancelDraftCard({
  draft,
  busy,
  onConfirm,
  onCancel,
}: {
  draft: ApiAssistantOrderCancelDraft;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-950">
      <p className="font-semibold">
        Đề xuất huỷ đơn · {draftStatusLabel(draft.status)}
      </p>
      <p className="mt-1">
        {draft.orderId} · trạng thái hiện tại: {draft.fromState}
      </p>
      <p className="text-red-800">Lý do: {draft.reason}</p>
      {draft.status === "applied" ? (
        <p className="text-emerald-700">
          Đơn đã chuyển sang {draft.toState ?? "Hủy"}.
        </p>
      ) : null}
      {draft.status === "draft" ? (
        <DraftActions
          busy={busy}
          confirmLabel="Xác nhận huỷ đơn"
          tone="red"
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
      ) : null}
    </div>
  );
}

export type AssistantChatHandle = {
  reset: () => void;
  focusInput: () => void;
};

const AssistantChat = forwardRef<
  AssistantChatHandle,
  {
    username: string;
    roles: string[];
    compact?: boolean;
  }
>(function AssistantChat({ username, roles, compact = false }, ref) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [lastQuestion, setLastQuestion] = useState("");
  const [error, setError] = useState("");
  const [draftBusy, setDraftBusy] = useState<string | null>(null);
  const nextId = useRef(1);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let cancelled = false;
    const stored = window.localStorage.getItem(CONVERSATION_KEY);
    if (!stored) {
      setRestoring(false);
      return;
    }
    void (async () => {
      try {
        const response = await fetch(
          `/api/assistant/conversations/${encodeURIComponent(stored)}`,
        );
        if (!response.ok) {
          if (response.status === 404 || response.status === 401) {
            window.localStorage.removeItem(CONVERSATION_KEY);
          }
          return;
        }
        const data = (await response.json()) as ApiAssistantConversation | null;
        if (
          cancelled ||
          !data ||
          typeof data.conversationId !== "string" ||
          !Array.isArray(data.turns)
        ) {
          return;
        }
        setConversationId(data.conversationId);
        setTurns(
          data.turns.map((turn) =>
            turn.role === "user"
              ? {
                  id: nextId.current++,
                  role: "user" as const,
                  text: turn.content,
                }
              : {
                  id: nextId.current++,
                  role: "assistant" as const,
                  text: turn.content,
                  citations: Array.isArray(turn.citations)
                    ? turn.citations
                    : [],
                  drafts: Array.isArray(turn.drafts) ? turn.drafts : [],
                  mode: turn.mode === "rules" ? "rules" : "ai",
                  model: typeof turn.model === "string" ? turn.model : null,
                  toolsUsed: Array.isArray(turn.toolsUsed)
                    ? turn.toolsUsed
                    : [],
                },
          ),
        );
        setTimeout(
          () => bottomRef.current?.scrollIntoView({ behavior: "smooth" }),
          50,
        );
      } catch {
        // Không khôi phục được thì bắt đầu hội thoại mới.
      } finally {
        if (!cancelled) {
          setRestoring(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function resetConversation(): void {
    setTurns([]);
    setConversationId(null);
    setError("");
    setInput("");
    window.localStorage.removeItem(CONVERSATION_KEY);
  }

  useImperativeHandle(ref, () => ({
    reset: resetConversation,
    focusInput: () => inputRef.current?.focus(),
  }));

  async function decideDraft(
    turnId: number,
    draft: ApiAssistantDraft,
    action: "confirm" | "cancel",
  ): Promise<void> {
    setDraftBusy(draft.id);
    setError("");
    try {
      const response = await fetch(
        `/api/assistant/drafts/${encodeURIComponent(draft.id)}/${action}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ version: draft.version }),
        },
      );
      const data = (await response.json().catch(() => null)) as
        | ApiAssistantDraft
        | ApiErrorBody
        | null;
      if (!response.ok) {
        const message =
          data && typeof (data as ApiErrorBody).message === "string"
            ? String((data as ApiErrorBody).message)
            : `Không ${action === "confirm" ? "xác nhận" : "huỷ"} được đề xuất.`;
        throw new Error(message);
      }
      const updated = data as ApiAssistantDraft;
      setTurns((current) =>
        current.map((turn) =>
          turn.id === turnId && turn.role === "assistant"
            ? {
                ...turn,
                drafts: turn.drafts.map((item) =>
                  item.id === updated.id ? updated : item,
                ),
              }
            : turn,
        ),
      );
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Không cập nhật được đề xuất.",
      );
    } finally {
      setDraftBusy(null);
    }
  }

  async function ask(raw: string): Promise<void> {
    const question = raw.trim();
    if (question.length < 3) {
      setError("Câu hỏi cần ít nhất 3 ký tự.");
      return;
    }
    if (loading || restoring) {
      return;
    }
    setError("");
    setInput("");
    setLastQuestion(question);
    const userId = nextId.current++;
    setTurns((current) => [
      ...current,
      { id: userId, role: "user", text: question },
    ]);
    setLoading(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const response = await fetch("/api/assistant/query", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          question,
          conversationId: conversationId ?? undefined,
        }),
        signal: controller.signal,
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
        !Array.isArray(answer.citations) ||
        typeof answer.conversationId !== "string"
      ) {
        throw new Error("API trả về dữ liệu không đúng dạng.");
      }
      setConversationId(answer.conversationId);
      window.localStorage.setItem(CONVERSATION_KEY, answer.conversationId);
      setTurns((current) => [
        ...current,
        {
          id: nextId.current++,
          role: "assistant",
          text: answer.answer,
          citations: answer.citations,
          drafts: Array.isArray(answer.drafts) ? answer.drafts : [],
          mode: answer.mode,
          model: answer.model,
          toolsUsed: Array.isArray(answer.toolsUsed)
            ? answer.toolsUsed
            : [],
        },
      ]);
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === "AbortError") {
        setError("Đã dừng yêu cầu.");
      } else {
        setError(
          caught instanceof Error ? caught.message : "Không hỏi được trợ lý.",
        );
      }
    } finally {
      abortRef.current = null;
      setLoading(false);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    }
  }

  return (
    <div
      className={
        compact
          ? "flex h-full min-h-0 flex-col gap-2"
          : "flex flex-col gap-4"
      }
    >
      {compact ? null : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-[11px] text-gray-500">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck size={13} className="text-emerald-600" />
            Chỉ đọc dữ liệu · không tự duyệt/giao hàng
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {restoring ? (
              <span className="text-gray-400">Đang khôi phục...</span>
            ) : null}
            {turns.length > 0 ? (
              <button
                type="button"
                onClick={resetConversation}
                className="rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-[10px] font-medium text-gray-700 hover:border-red-200 hover:bg-red-50 hover:text-red-800"
              >
                Hội thoại mới
              </button>
            ) : null}
            <span>
              {username} · {roles.join(" · ")}
            </span>
          </div>
        </div>
      )}

      <div className={compact ? "min-h-0 flex-1 overflow-y-auto pr-1" : ""}>
        <div className="flex flex-col gap-3">
          {compact && restoring ? (
            <p className="px-1 text-[11px] text-gray-400">
              Đang khôi phục hội thoại...
            </p>
          ) : null}
          {turns.length === 0 ? (
            <div
              className={
                compact
                  ? "flex flex-col gap-2 rounded-lg border border-gray-200 bg-white p-3"
                  : "flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-5"
              }
            >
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
              <div className={`grid gap-2 ${compact ? "grid-cols-1" : "sm:grid-cols-2"}`}>
                {SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => void ask(suggestion)}
                    disabled={restoring || loading}
                    className="rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-left text-sm text-gray-700 hover:border-red-200 hover:bg-red-50 hover:text-red-800 disabled:opacity-50"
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
                  {turn.drafts.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      {turn.drafts.map((draft) =>
                        draft.type === "order-cancel" ? (
                          <OrderCancelDraftCard
                            key={draft.id}
                            draft={draft}
                            busy={draftBusy === draft.id}
                            onConfirm={() =>
                              void decideDraft(turn.id, draft, "confirm")
                            }
                            onCancel={() =>
                              void decideDraft(turn.id, draft, "cancel")
                            }
                          />
                        ) : (
                          <RestockDraftCard
                            key={draft.id}
                            draft={draft}
                            busy={draftBusy === draft.id}
                            onConfirm={() =>
                              void decideDraft(turn.id, draft, "confirm")
                            }
                            onCancel={() =>
                              void decideDraft(turn.id, draft, "cancel")
                            }
                          />
                        ),
                      )}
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
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="rounded-md border border-gray-200 bg-white px-2 py-1 text-[11px] font-medium text-gray-600 hover:border-red-200 hover:bg-red-50 hover:text-red-800"
              >
                Dừng
              </button>
            </div>
          ) : null}
          <div ref={bottomRef} />
        </div>
      </div>

      {error !== "" ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <span>{error}</span>
          {lastQuestion !== "" ? (
            <button
              type="button"
              onClick={() => void ask(lastQuestion)}
              className="rounded-md border border-red-200 bg-white px-2 py-1 text-[11px] font-medium text-red-800 hover:bg-red-100"
            >
              Thử lại
            </button>
          ) : null}
        </div>
      ) : null}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void ask(input);
        }}
        className="flex items-end gap-2 rounded-lg border border-gray-200 bg-white p-2"
      >
        <textarea
          ref={inputRef}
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
          disabled={restoring}
          placeholder={
            restoring
              ? "Đang khôi phục hội thoại..."
              : "Ví dụ: Đơn nào quá hạn? Có gì chờ duyệt? SKU nào sắp hết?"
          }
          className="min-h-[44px] flex-1 resize-none rounded-md border-0 px-3 py-2 text-sm text-gray-900 outline-none disabled:bg-gray-50"
        />
        <button
          type="submit"
          disabled={loading || restoring || input.trim().length < 3}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md bg-red-700 px-3 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50"
        >
          <Send size={15} />
          Hỏi
        </button>
      </form>
    </div>
  );
});

export default AssistantChat;
