"use client";

import { useEffect, useReducer, useCallback } from "react";

// ── types ──────────────────────────────────────────────────────────────────
export type ToastKind = "ok" | "err" | "info";

interface ToastEntry {
  id: number;
  message: string;
  kind: ToastKind;
}

interface ToastEvent extends CustomEvent {
  detail: { message: string; kind: ToastKind };
}

// ── global dispatcher ──────────────────────────────────────────────────────
let _seq = 0;

/**
 * Dispatch a toast from anywhere — no provider needed.
 * Usage: toast("Saved!", "ok")
 */
export function toast(message: string, kind: ToastKind = "info"): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("toast", { detail: { message, kind } }) as ToastEvent
  );
}

// ── reducer ────────────────────────────────────────────────────────────────
type Action =
  | { type: "ADD"; entry: ToastEntry }
  | { type: "REMOVE"; id: number };

function reducer(state: ToastEntry[], action: Action): ToastEntry[] {
  switch (action.type) {
    case "ADD":
      return [...state, action.entry];
    case "REMOVE":
      return state.filter((t) => t.id !== action.id);
    default:
      return state;
  }
}

// ── kind styling ───────────────────────────────────────────────────────────
const kindStyles: Record<ToastKind, { bar: string; icon: string; label: string }> = {
  ok:   { bar: "border-ok",   icon: "text-ok",   label: "✓" },
  err:  { bar: "border-bad",  icon: "text-bad",  label: "✕" },
  info: { bar: "border-accent", icon: "text-accent", label: "i" },
};

const AUTO_DISMISS_MS = 3500;

// ── ToastHost ──────────────────────────────────────────────────────────────
/**
 * Mount once in your layout (or any page). Listens for "toast" CustomEvents
 * dispatched via `toast()` and renders a stacked list bottom-right.
 */
export function ToastHost() {
  const [toasts, dispatch] = useReducer(reducer, []);

  const remove = useCallback((id: number) => {
    dispatch({ type: "REMOVE", id });
  }, []);

  useEffect(() => {
    function handle(e: Event) {
      const { message, kind } = (e as ToastEvent).detail;
      const id = ++_seq;
      dispatch({ type: "ADD", entry: { id, message, kind } });
      setTimeout(() => remove(id), AUTO_DISMISS_MS);
    }
    window.addEventListener("toast", handle);
    return () => window.removeEventListener("toast", handle);
  }, [remove]);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      role="status"
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 items-end pointer-events-none"
    >
      {toasts.map((t) => {
        const s = kindStyles[t.kind];
        return (
          <div
            key={t.id}
            className={[
              "pointer-events-auto flex items-start gap-3 min-w-[220px] max-w-sm",
              "bg-panel border border-line rounded-xl px-4 py-3 shadow-lg",
              "border-l-4",
              s.bar,
              "animate-[slide-in_0.18s_ease-out]",
            ].join(" ")}
          >
            <span className={`text-sm font-bold shrink-0 ${s.icon}`} aria-hidden="true">
              {s.label}
            </span>
            <p className="text-sm text-gray-200 flex-1 break-words">{t.message}</p>
            <button
              onClick={() => remove(t.id)}
              className="shrink-0 text-gray-500 hover:text-gray-200 transition-colors ml-1 -mt-0.5"
              aria-label="Dismiss"
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
