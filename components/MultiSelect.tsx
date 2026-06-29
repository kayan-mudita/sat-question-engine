"use client";
import { useEffect, useRef, useState } from "react";

export interface MultiOption<T extends string> { value: T; label: string; title?: string }

// Compact "select all that apply" dropdown: a button showing the current selection,
// opening a checklist popover. Empty selection renders as "Any".
export function MultiSelect<T extends string>({
  label,
  options,
  selected,
  onChange,
  emptyLabel = "Any",
  className,
}: {
  label: string;
  options: MultiOption<T>[];
  selected: Set<T>;
  onChange: (next: Set<T>) => void;
  emptyLabel?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const summary =
    selected.size === 0
      ? emptyLabel
      : options.filter((o) => selected.has(o.value)).map((o) => o.label).join(", ");

  function toggle(v: T) {
    const n = new Set(selected);
    n.has(v) ? n.delete(v) : n.add(v);
    onChange(n);
  }

  return (
    <div className={`relative ${className ?? ""}`} ref={ref}>
      <div className="text-xs text-gray-400 mb-1">{label}{selected.size ? ` (${selected.size})` : ""}</div>
      <button
        type="button"
        className="input text-sm w-full flex items-center justify-between gap-2 text-left"
        onClick={() => setOpen((o) => !o)}
      >
        <span className={`truncate ${selected.size ? "" : "text-gray-500"}`}>{summary}</span>
        <span className="text-gray-500 shrink-0 text-xs">▾</span>
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-full card p-1 max-h-56 overflow-auto shadow-xl border border-line">
          {options.map((o) => (
            <label
              key={o.value}
              title={o.title}
              className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-white/5 cursor-pointer text-sm"
            >
              <input
                type="checkbox"
                className="accent-accent"
                checked={selected.has(o.value)}
                onChange={() => toggle(o.value)}
              />
              <span className="truncate">{o.label}</span>
            </label>
          ))}
          {selected.size > 0 && (
            <button
              type="button"
              className="text-xs text-gray-500 hover:text-white w-full text-left px-2 py-1.5"
              onClick={() => onChange(new Set())}
            >
              Clear {label.toLowerCase()}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
