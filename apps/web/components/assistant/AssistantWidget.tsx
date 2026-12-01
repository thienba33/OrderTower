"use client";

// SPDX-License-Identifier: Apache-2.0
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Bot, X } from "lucide-react";
import AssistantChat from "./AssistantChat";
import { canAccessScreen } from "@/lib/roles";
import type { Session } from "@/lib/auth";

// Widget nổi để vừa xem trang hiện tại vừa chat. Không dùng modal/backdrop
// nên người dùng vẫn cuộn và thao tác được trang phía sau.
export function AssistantWidget({ session }: { session?: Session | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (
    !session ||
    pathname.startsWith("/assistant") ||
    !canAccessScreen("/assistant", session.roles)
  ) {
    return null;
  }

  return (
    <>
      {open ? (
        <section
          aria-label="Trợ lý AI"
          className="fixed bottom-20 right-4 z-40 flex h-[min(620px,calc(100dvh-7rem))] w-[min(420px,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-50 shadow-2xl md:right-6"
        >
          <header className="flex h-12 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-red-50 text-red-700">
              <Bot size={16} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900">
                Trợ lý AI
              </p>
              <p className="text-[11px] text-slate-500">
                Theo dõi trang hiện tại và chat
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Đóng trợ lý AI"
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X size={17} aria-hidden="true" />
            </button>
          </header>
          <div className="min-h-0 flex-1 p-2 md:p-3">
            <AssistantChat
              compact
              username={session.username}
              roles={session.roles}
            />
          </div>
        </section>
      ) : null}

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={open ? "Đóng trợ lý AI" : "Mở trợ lý AI"}
        title={open ? "Đóng trợ lý AI" : "Trợ lý AI"}
        className={
          open
            ? "fixed bottom-4 right-4 z-40 flex h-12 w-12 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-lg hover:bg-slate-50 md:right-6"
            : "fixed bottom-4 right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-white shadow-xl transition hover:bg-slate-800 md:right-6"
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
