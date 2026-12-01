"use client";

// SPDX-License-Identifier: Apache-2.0
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bot,
  ExternalLink,
  MessageSquarePlus,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import AssistantChat, { type AssistantChatHandle } from "./AssistantChat";
import { canAccessScreen } from "@/lib/roles";
import type { Session } from "@/lib/auth";

// Thanh chức năng hiện trước, thân chat mở sau một nhịp ngắn để người dùng
// thấy rõ các thao tác AI trước khi hội thoại xuất hiện. Giữ nhịp ngắn để
// không có cảm giác chờ sau khi thanh đã hiện.
const BAR_REVEAL_MS = 110;
const CLOSE_MS = 220;

const ACTION_CLASS =
  "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-1";

// Widget nổi để vừa xem trang hiện tại vừa chat. Không dùng modal/backdrop
// nên người dùng vẫn cuộn và thao tác được trang phía sau.
export function AssistantWidget({ session }: { session?: Session | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [shown, setShown] = useState(false);
  const chatRef = useRef<AssistantChatHandle>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);

  const clearPending = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const close = useCallback(() => {
    clearPending();
    setExpanded(false);
    setShown(false);
    timerRef.current = setTimeout(() => {
      setOpen(false);
      timerRef.current = null;
    }, CLOSE_MS);
  }, [clearPending]);

  const openWidget = useCallback(() => {
    clearPending();
    setOpen(true);
    rafRef.current = requestAnimationFrame(() => {
      setShown(true);
      rafRef.current = null;
    });
    timerRef.current = setTimeout(() => {
      setExpanded(true);
      timerRef.current = null;
    }, BAR_REVEAL_MS);
  }, [clearPending]);

  useEffect(() => clearPending, [clearPending]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, close]);

  if (
    !session ||
    pathname.startsWith("/assistant") ||
    !canAccessScreen("/assistant", session.roles)
  ) {
    return null;
  }

  const toggle = () => {
    if (open) {
      close();
    } else {
      openWidget();
    }
  };

  const revealChat = () => {
    clearPending();
    setExpanded(true);
  };

  const newConversation = () => {
    revealChat();
    chatRef.current?.reset();
    window.setTimeout(() => chatRef.current?.focusInput(), 120);
  };

  const quickAsk = () => {
    revealChat();
    window.setTimeout(() => chatRef.current?.focusInput(), 120);
  };

  return (
    <>
      {open ? (
        <section
          id="assistant-widget-panel"
          aria-label="Trợ lý AI"
          className={`fixed bottom-20 right-4 z-40 w-[min(420px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none md:right-6 ${
            shown ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
          }`}
        >
          <header className="flex h-14 items-center gap-2 px-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-700">
              <Bot size={17} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold leading-5 text-slate-900">
                Trợ lý AI
              </p>
              <p className="flex items-center gap-1 text-[10px] leading-4 text-slate-500">
                <ShieldCheck
                  size={11}
                  className="shrink-0 text-emerald-600"
                  aria-hidden="true"
                />
                Chỉ đọc dữ liệu
              </p>
            </div>
            <button
              type="button"
              onClick={newConversation}
              aria-label="Hội thoại mới"
              title="Hội thoại mới"
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-slate-200 px-2.5 text-[11px] font-medium text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-1"
            >
              <RotateCcw size={13} aria-hidden="true" />
              <span className="hidden sm:inline">Hội thoại mới</span>
            </button>
            <button
              type="button"
              onClick={quickAsk}
              aria-label="Hỏi nhanh"
              title="Hỏi nhanh"
              className={ACTION_CLASS}
            >
              <MessageSquarePlus size={16} aria-hidden="true" />
            </button>
            <Link
              href="/assistant"
              target="_blank"
              rel="noreferrer"
              aria-label="Mở trang đầy đủ"
              title="Mở trang đầy đủ"
              className={ACTION_CLASS}
            >
              <ExternalLink size={16} aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={close}
              aria-label="Đóng trợ lý AI"
              title="Đóng trợ lý AI"
              className={ACTION_CLASS}
            >
              <X size={17} aria-hidden="true" />
            </button>
          </header>

          <div
            aria-hidden={!expanded}
            className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${
              expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
            }`}
          >
            <div className="min-h-0 overflow-hidden">
              <div className="h-[min(564px,calc(100dvh-10.5rem))] border-t border-slate-200 bg-slate-50 p-2 md:p-3">
                <AssistantChat
                  ref={chatRef}
                  compact
                  username={session.username}
                  roles={session.roles}
                />
              </div>
            </div>
          </div>
        </section>
      ) : null}

      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls="assistant-widget-panel"
        aria-label={open ? "Đóng trợ lý AI" : "Mở trợ lý AI"}
        title={open ? "Đóng trợ lý AI" : "Trợ lý AI"}
        className={
          open
            ? "fixed bottom-4 right-4 z-40 flex h-12 w-12 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-lg hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 md:right-6"
            : "fixed bottom-4 right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-white shadow-xl transition hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 md:right-6"
        }
      >
        {open ? (
          <X size={20} aria-hidden="true" />
        ) : (
          <Bot size={24} aria-hidden="true" />
        )}
      </button>
    </>
  );
}
