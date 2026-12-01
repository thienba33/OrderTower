"use client";

// SPDX-License-Identifier: Apache-2.0
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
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
const POSITION_KEY = "ot-assistant-widget-position";
const LAUNCHER_SIZE = 56;
const LAUNCHER_SIZE_OPEN = 48;
const PANEL_HEADER_HEIGHT = 56;
const PANEL_MAX_WIDTH = 420;
const PANEL_MAX_HEIGHT = 620;
const PANEL_MIN_HEIGHT = 260;
const PANEL_GAP = 16;
const VIEWPORT_MARGIN = 16;
const DRAG_MARGIN = 8;
const DRAG_THRESHOLD = 4;

const ACTION_CLASS =
  "flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-1";

type Point = { x: number; y: number };
type PanelSide = "above" | "below";
type Viewport = { width: number; height: number };

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  origin: Point;
  moved: boolean;
  last: Point;
  fromLauncher: boolean;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function defaultPoint(size: number): Point {
  const xMargin = window.innerWidth >= 768 ? 24 : 16;
  return {
    x: window.innerWidth - xMargin - size / 2,
    y: window.innerHeight - 16 - size / 2,
  };
}

function clampLauncher(point: Point, size: number, viewport: Viewport): Point {
  const half = size / 2;
  return {
    x: clamp(point.x, half + DRAG_MARGIN, viewport.width - half - DRAG_MARGIN),
    y: clamp(point.y, half + DRAG_MARGIN, viewport.height - half - DRAG_MARGIN),
  };
}

function panelSpace(
  anchor: Point,
  size: number,
  viewport: Viewport,
): { above: number; below: number } {
  const top = anchor.y - size / 2;
  const bottom = anchor.y + size / 2;
  return {
    above: top - PANEL_GAP - VIEWPORT_MARGIN,
    below: viewport.height - bottom - PANEL_GAP - VIEWPORT_MARGIN,
  };
}

// Khi panel đang mở, giữ cả panel trong viewport: neo bị kẹp theo chiều cao
// panel để không kéo panel ra ngoài màn hình.
function clampAnchor(
  point: Point,
  size: number,
  viewport: Viewport,
  side?: PanelSide,
  panelHeight?: number,
): Point {
  const half = size / 2;
  let minY = half + DRAG_MARGIN;
  let maxY = viewport.height - half - DRAG_MARGIN;
  if (side !== undefined && panelHeight !== undefined) {
    if (side === "above") {
      minY = Math.max(
        minY,
        panelHeight + PANEL_GAP + VIEWPORT_MARGIN + half,
      );
    } else {
      maxY = Math.min(
        maxY,
        viewport.height -
          panelHeight -
          PANEL_GAP -
          VIEWPORT_MARGIN -
          half,
      );
    }
  }
  if (minY > maxY) {
    minY = half + DRAG_MARGIN;
    maxY = viewport.height - half - DRAG_MARGIN;
  }
  return {
    x: clamp(point.x, half + DRAG_MARGIN, viewport.width - half - DRAG_MARGIN),
    y: clamp(point.y, minY, maxY),
  };
}

function panelBoxStyle(
  anchor: Point,
  size: number,
  side: PanelSide,
  panelHeight: number,
  viewport: Viewport,
): CSSProperties {
  const width = Math.min(
    PANEL_MAX_WIDTH,
    viewport.width - 2 * VIEWPORT_MARGIN,
  );
  const left = clamp(
    anchor.x - width / 2,
    VIEWPORT_MARGIN,
    viewport.width - width - VIEWPORT_MARGIN,
  );
  const top = anchor.y - size / 2;
  const bottom = anchor.y + size / 2;
  if (side === "above") {
    const desiredBottom = viewport.height - top + PANEL_GAP;
    const maxBottom = viewport.height - VIEWPORT_MARGIN - panelHeight;
    return {
      left,
      bottom: Math.min(desiredBottom, maxBottom),
      width,
    };
  }
  const desiredTop = bottom + PANEL_GAP;
  const maxTop = viewport.height - VIEWPORT_MARGIN - panelHeight;
  return {
    left,
    top: Math.max(VIEWPORT_MARGIN, Math.min(desiredTop, maxTop)),
    width,
  };
}

// Widget nổi để vừa xem trang hiện tại vừa chat. Không dùng modal/backdrop
// nên người dùng vẫn cuộn và thao tác được trang phía sau. Nút nổi và thanh
// chức năng đều kéo được; vị trí được nhớ trong localStorage.
export function AssistantWidget({ session }: { session?: Session | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [shown, setShown] = useState(false);
  const [pos, setPos] = useState<Point | null>(null);
  const [viewport, setViewport] = useState<Viewport>({
    width: 0,
    height: 0,
  });
  const [panelSide, setPanelSide] = useState<PanelSide>("above");
  const [panelHeight, setPanelHeight] = useState(PANEL_MAX_HEIGHT);
  const [dragging, setDragging] = useState(false);
  const chatRef = useRef<AssistantChatHandle>(null);
  const posRef = useRef<Point | null>(null);
  const dragRef = useRef<DragState | null>(null);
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

  // Đọc vị trí đã lưu, cập nhật viewport và giữ nút trong màn hình khi resize.
  useEffect(() => {
    const readStored = (): Point | null => {
      try {
        const raw = window.localStorage.getItem(POSITION_KEY);
        if (!raw) {
          return null;
        }
        const parsed = JSON.parse(raw) as Partial<Point>;
        if (typeof parsed.x === "number" && typeof parsed.y === "number") {
          return { x: parsed.x, y: parsed.y };
        }
      } catch {
        // Vị trí hỏng thì dùng mặc định.
      }
      return null;
    };

    const nextViewport = {
      width: window.innerWidth,
      height: window.innerHeight,
    };
    const initial = clampLauncher(
      readStored() ?? defaultPoint(LAUNCHER_SIZE),
      LAUNCHER_SIZE,
      nextViewport,
    );
    setViewport(nextViewport);
    posRef.current = initial;
    setPos(initial);

    const onResize = () => {
      const next = {
        width: window.innerWidth,
        height: window.innerHeight,
      };
      setViewport(next);
      setPos((current) => {
        const clamped = clampLauncher(
          current ?? defaultPoint(LAUNCHER_SIZE),
          LAUNCHER_SIZE,
          next,
        );
        posRef.current = clamped;
        return clamped;
      });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Panel đang mở mà viewport đổi kích thước thì tính lại chiều cao vừa chỗ.
  useEffect(() => {
    if (!open) {
      return;
    }
    const onResize = () => {
      const anchor = posRef.current;
      if (!anchor) {
        return;
      }
      const nextViewport = {
        width: window.innerWidth,
        height: window.innerHeight,
      };
      const spaces = panelSpace(anchor, LAUNCHER_SIZE_OPEN, nextViewport);
      const available =
        panelSide === "above" ? spaces.above : spaces.below;
      setPanelHeight(
        Math.min(
          PANEL_MAX_HEIGHT,
          Math.max(PANEL_MIN_HEIGHT, available),
        ),
      );
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [open, panelSide]);

  const openWidget = useCallback(() => {
    clearPending();
    const currentViewport =
      viewport.width > 0
        ? viewport
        : { width: window.innerWidth, height: window.innerHeight };
    const anchor =
      posRef.current ??
      clampLauncher(
        defaultPoint(LAUNCHER_SIZE),
        LAUNCHER_SIZE,
        currentViewport,
      );
    if (posRef.current === null) {
      posRef.current = anchor;
      setPos(anchor);
    }
    const spaces = panelSpace(anchor, LAUNCHER_SIZE, currentViewport);
    const side: PanelSide = spaces.above >= spaces.below ? "above" : "below";
    const available = side === "above" ? spaces.above : spaces.below;
    setPanelSide(side);
    setPanelHeight(
      Math.min(PANEL_MAX_HEIGHT, Math.max(PANEL_MIN_HEIGHT, available)),
    );
    setOpen(true);
    rafRef.current = requestAnimationFrame(() => {
      setShown(true);
      rafRef.current = null;
    });
    timerRef.current = setTimeout(() => {
      setExpanded(true);
      timerRef.current = null;
    }, BAR_REVEAL_MS);
  }, [clearPending, viewport]);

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

  const launcherSize = open ? LAUNCHER_SIZE_OPEN : LAUNCHER_SIZE;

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

  const beginDrag = (
    event: ReactPointerEvent<HTMLElement>,
    fromLauncher: boolean,
  ): void => {
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }
    const currentViewport =
      viewport.width > 0
        ? viewport
        : { width: window.innerWidth, height: window.innerHeight };
    const anchor =
      posRef.current ??
      clampLauncher(
        defaultPoint(LAUNCHER_SIZE),
        LAUNCHER_SIZE,
        currentViewport,
      );
    if (posRef.current === null) {
      posRef.current = anchor;
      setPos(anchor);
    }
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin: anchor,
      moved: false,
      last: anchor,
      fromLauncher,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Trình duyệt không hỗ trợ pointer capture thì vẫn kéo bằng move.
    }
    if (!fromLauncher) {
      event.preventDefault();
    }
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
    const next = clampAnchor(
      { x: drag.origin.x + dx, y: drag.origin.y + dy },
      launcherSize,
      viewport,
      open ? panelSide : undefined,
      open ? panelHeight : undefined,
    );
    drag.last = next;
    posRef.current = next;
    setPos(next);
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
    if (drag.moved) {
      try {
        window.localStorage.setItem(
          POSITION_KEY,
          JSON.stringify(drag.last),
        );
      } catch {
        // Không lưu được vị trí thì vẫn giữ vị trí trong phiên.
      }
      return;
    }
    if (!cancelled && drag.fromLauncher) {
      toggle();
    }
  };

  const endDrag = (event: ReactPointerEvent<HTMLElement>): void => {
    finishDrag(event, false);
  };

  const cancelDrag = (event: ReactPointerEvent<HTMLElement>): void => {
    finishDrag(event, true);
  };

  const onLauncherClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    // Click bàn phím (Enter/Space) có detail = 0; click chuột/chạm đã xử lý
    // ở pointerup để phân biệt kéo và bấm.
    if (event.detail === 0) {
      toggle();
    }
  };

  const panelStyle =
    pos !== null && viewport.width > 0
      ? panelBoxStyle(pos, launcherSize, panelSide, panelHeight, viewport)
      : undefined;

  const launcherStyle: CSSProperties | undefined =
    pos !== null
      ? {
          left: pos.x - launcherSize / 2,
          top: pos.y - launcherSize / 2,
          width: launcherSize,
          height: launcherSize,
        }
      : undefined;

  return (
    <>
      {open ? (
        <section
          id="assistant-widget-panel"
          aria-label="Trợ lý AI"
          style={panelStyle}
          className={`fixed z-40 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none ${
            panelStyle ? "" : "bottom-20 right-4 w-[min(420px,calc(100vw-2rem))] md:right-6"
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
              beginDrag(event, false);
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
        onClick={onLauncherClick}
        onPointerDown={(event) => beginDrag(event, true)}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={cancelDrag}
        aria-expanded={open}
        aria-controls="assistant-widget-panel"
        aria-label={open ? "Đóng trợ lý AI" : "Mở trợ lý AI"}
        title={
          open
            ? "Đóng trợ lý AI · kéo để di chuyển"
            : "Trợ lý AI · kéo để di chuyển"
        }
        style={launcherStyle}
        className={`fixed z-40 flex touch-none select-none items-center justify-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 ${
          pos === null ? "bottom-4 right-4 md:right-6" : ""
        } ${
          dragging ? "scale-105 cursor-grabbing" : "cursor-grab"
        } ${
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
