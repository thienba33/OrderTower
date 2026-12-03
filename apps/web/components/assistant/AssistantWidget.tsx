"use client";

// SPDX-License-Identifier: Apache-2.0
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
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
const PANEL_POSITION_KEY = "ot-assistant-widget-panel-position";
const LAUNCHER_SIZE_OPEN = 48;
const PANEL_HEADER_HEIGHT = 56;
const PANEL_MAX_WIDTH = 420;
const PANEL_MAX_HEIGHT = 620;
const PANEL_MIN_HEIGHT = 260;
const PANEL_GAP = 16;
const VIEWPORT_MARGIN = 16;
const DRAG_THRESHOLD = 4;

const ACTION_CLASS =
  "flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-1";

type Viewport = { width: number; height: number };
type PanelAnchor = { left: number; top: number };

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  origin: PanelAnchor;
  moved: boolean;
  last: PanelAnchor;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function clampPanelAnchor(
  anchor: PanelAnchor,
  width: number,
  height: number,
  viewport: Viewport,
): PanelAnchor {
  return {
    left: clamp(
      anchor.left,
      VIEWPORT_MARGIN,
      Math.max(VIEWPORT_MARGIN, viewport.width - width - VIEWPORT_MARGIN),
    ),
    top: clamp(
      anchor.top,
      VIEWPORT_MARGIN,
      Math.max(VIEWPORT_MARGIN, viewport.height - height - VIEWPORT_MARGIN),
    ),
  };
}

// Widget nổi để vừa xem trang hiện tại vừa chat. Không dùng modal/backdrop
// nên người dùng vẫn cuộn và thao tác được trang phía sau. Icon AI cố định
// ở góc dưới phải; thanh chức năng kéo panel đi và vị trí panel được nhớ.
export function AssistantWidget({ session }: { session?: Session | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [shown, setShown] = useState(false);
  const [viewport, setViewport] = useState<Viewport>({
    width: 0,
    height: 0,
  });
  const [customAnchor, setCustomAnchor] = useState<PanelAnchor | null>(null);
  const [dragging, setDragging] = useState(false);
  const chatRef = useRef<AssistantChatHandle>(null);
  const dragRef = useRef<DragState | null>(null);
  const launcherDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const suppressLauncherClickRef = useRef(false);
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

  // Đọc vị trí panel đã lưu và cập nhật viewport khi resize.
  useEffect(() => {
    const readStored = (): PanelAnchor | null => {
      try {
        const raw = window.localStorage.getItem(PANEL_POSITION_KEY);
        if (!raw) {
          return null;
        }
        const parsed = JSON.parse(raw) as Partial<PanelAnchor>;
        if (
          typeof parsed.left === "number" &&
          typeof parsed.top === "number"
        ) {
          return { left: parsed.left, top: parsed.top };
        }
      } catch {
        // Vị trí hỏng thì dùng vị trí mặc định.
      }
      return null;
    };

    const updateViewport = () => {
      setViewport({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };
    updateViewport();
    const stored = readStored();
    if (stored !== null) {
      setCustomAnchor(stored);
    }
    window.addEventListener("resize", updateViewport);
    return () => window.removeEventListener("resize", updateViewport);
  }, []);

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
    pathname.startsWith("/workspace/assistant") ||
    !canAccessScreen("/workspace/assistant", session.roles)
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

  const panelWidth =
    viewport.width > 0
      ? Math.min(
          PANEL_MAX_WIDTH,
          viewport.width - 2 * VIEWPORT_MARGIN,
        )
      : PANEL_MAX_WIDTH;
  // Panel cao tối đa bằng khoảng trống phía trên icon đang mở, để vị trí
  // mặc định (dưới icon) không đè lên icon.
  const panelHeight =
    viewport.height > 0
      ? Math.min(
          PANEL_MAX_HEIGHT,
          Math.max(PANEL_MIN_HEIGHT, viewport.height - 96),
        )
      : PANEL_MAX_HEIGHT;
  const defaultLeft =
    viewport.width > 0
      ? viewport.width -
        (viewport.width >= 768 ? 24 : 16) -
        panelWidth
      : 0;
  const defaultBottomY =
    viewport.height > 0
      ? Math.max(
          viewport.height -
            16 -
            LAUNCHER_SIZE_OPEN -
            PANEL_GAP,
          panelHeight + VIEWPORT_MARGIN,
        )
      : 0;
  const defaultTop = Math.max(
    VIEWPORT_MARGIN,
    defaultBottomY - panelHeight,
  );
  const resolvedCustom =
    customAnchor !== null
      ? clampPanelAnchor(
          customAnchor,
          panelWidth,
          panelHeight,
          viewport,
        )
      : null;
  const panelStyle: CSSProperties | undefined =
    viewport.width > 0
      ? resolvedCustom !== null
        ? {
            left: resolvedCustom.left,
            top: resolvedCustom.top,
            width: panelWidth,
          }
        : {
            left: defaultLeft,
            bottom: viewport.height - defaultBottomY,
            width: panelWidth,
          }
      : undefined;

  const beginDrag = (event: ReactPointerEvent<HTMLElement>): void => {
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }
    // Chỉ kéo khi chat đã mở để vị trí thanh không nhảy trong lúc mở.
    if (!expanded) {
      return;
    }
    const origin =
      resolvedCustom ?? { left: defaultLeft, top: defaultTop };
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin,
      moved: false,
      last: origin,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Trình duyệt không hỗ trợ pointer capture thì vẫn kéo bằng move.
    }
    event.preventDefault();
  };

  const moveDrag = (event: ReactPointerEvent<HTMLElement>): void => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) {
      return;
    }
    if (!drag.moved) {
      drag.moved = true;
      setDragging(true);
    }
    const next = clampPanelAnchor(
      { left: drag.origin.left + dx, top: drag.origin.top + dy },
      panelWidth,
      panelHeight,
      viewport,
    );
    drag.last = next;
    setCustomAnchor(next);
  };

  const finishDrag = (
    event: ReactPointerEvent<HTMLElement>,
    cancelled: boolean,
  ): void => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    dragRef.current = null;
    setDragging(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer đã được nhả trước đó.
    }
    if (drag.moved && !cancelled) {
      try {
        window.localStorage.setItem(
          PANEL_POSITION_KEY,
          JSON.stringify(drag.last),
        );
      } catch {
        // Không lưu được vị trí thì vẫn giữ vị trí trong phiên.
      }
    }
  };

  const endDrag = (event: ReactPointerEvent<HTMLElement>): void => {
    finishDrag(event, false);
  };

  const cancelDrag = (event: ReactPointerEvent<HTMLElement>): void => {
    finishDrag(event, true);
  };

  // Icon AI cố định: nếu người dùng kéo icon thì không mở chat ngoài ý muốn.
  const onLauncherPointerDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ): void => {
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }
    suppressLauncherClickRef.current = false;
    launcherDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Không hỗ trợ pointer capture thì vẫn bấm được bình thường.
    }
  };

  const onLauncherPointerMove = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ): void => {
    const drag = launcherDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || drag.moved) {
      return;
    }
    if (
      Math.hypot(
        event.clientX - drag.startX,
        event.clientY - drag.startY,
      ) >= DRAG_THRESHOLD
    ) {
      drag.moved = true;
      suppressLauncherClickRef.current = true;
    }
  };

  const onLauncherPointerUp = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ): void => {
    const drag = launcherDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    launcherDragRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer đã được nhả trước đó.
    }
  };

  const onLauncherPointerCancel = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ): void => {
    const drag = launcherDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    launcherDragRef.current = null;
    suppressLauncherClickRef.current = false;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer đã được nhả trước đó.
    }
  };

  return (
    <>
      {open ? (
        <section
          id="assistant-widget-panel"
          aria-label="Trợ lý AI"
          style={panelStyle}
          className={`fixed z-40 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none ${
            panelStyle
              ? ""
              : "bottom-20 right-4 w-[min(420px,calc(100vw-2rem))] md:right-6"
          } ${
            shown ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
          }`}
        >
          <header
            onPointerDown={(event) => {
              if (
                (event.target as HTMLElement).closest("button, a") !== null
              ) {
                return;
              }
              beginDrag(event);
            }}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={cancelDrag}
            className={`flex h-14 touch-none select-none items-center gap-2 px-3 ${
              dragging ? "cursor-grabbing" : "cursor-grab"
            }`}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-700">
              <Bot size={17} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1" title="Kéo để di chuyển">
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
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-slate-200 px-2.5 text-[11px] font-medium text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-1"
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
              href="/workspace/assistant"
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
              <div
                style={{
                  height: Math.max(
                    160,
                    panelHeight - PANEL_HEADER_HEIGHT,
                  ),
                }}
                className="border-t border-slate-200 bg-slate-50 p-2 md:p-3"
              >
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
        onClick={() => {
          if (suppressLauncherClickRef.current) {
            suppressLauncherClickRef.current = false;
            return;
          }
          toggle();
        }}
        onPointerDown={onLauncherPointerDown}
        onPointerMove={onLauncherPointerMove}
        onPointerUp={onLauncherPointerUp}
        onPointerCancel={onLauncherPointerCancel}
        aria-expanded={open}
        aria-controls="assistant-widget-panel"
        aria-label={open ? "Đóng trợ lý AI" : "Mở trợ lý AI"}
        title={open ? "Đóng trợ lý AI" : "Trợ lý AI"}
        className={`fixed bottom-4 right-4 z-40 flex touch-none select-none items-center justify-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 md:right-6 ${
          open
            ? "h-12 w-12 border border-slate-200 bg-white text-slate-700 shadow-lg hover:bg-slate-50"
            : "h-14 w-14 bg-primary text-white shadow-xl hover:bg-slate-800"
        }`}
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
