"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  KeyboardEvent,
} from "react";

// ── types ──────────────────────────────────────────────────────────────────
export interface SpecOption {
  id: string;
  subsection: string;
  domain: string;
}

export interface SubsectionPickerProps {
  specs: SpecOption[];
  value: string;
  onChange: (id: string) => void;
}

// ── domain accent colours ──────────────────────────────────────────────────
const DOMAIN_ACCENT: Record<string, string> = {
  Algebra:                         "text-accent",
  "Advanced Math":                 "text-accent2",
  "Geometry and Trigonometry":     "text-ok",
  "Problem-Solving and Data Analysis": "text-warn",
  "Craft and Structure":           "text-cyan-400",
  "Information and Ideas":         "text-fuchsia-400",
  "Expression of Ideas":           "text-lime-400",
  "Standard English Conventions":  "text-rose-400",
};

const DOMAIN_BG: Record<string, string> = {
  Algebra:                         "bg-accent/10",
  "Advanced Math":                 "bg-accent2/10",
  "Geometry and Trigonometry":     "bg-ok/10",
  "Problem-Solving and Data Analysis": "bg-warn/10",
  "Craft and Structure":           "bg-cyan-400/10",
  "Information and Ideas":         "bg-fuchsia-400/10",
  "Expression of Ideas":           "bg-lime-400/10",
  "Standard English Conventions":  "bg-rose-400/10",
};

// ── helpers ────────────────────────────────────────────────────────────────
function groupByDomain(specs: SpecOption[]): [string, SpecOption[]][] {
  const map = new Map<string, SpecOption[]>();
  for (const s of specs) {
    if (!map.has(s.domain)) map.set(s.domain, []);
    map.get(s.domain)!.push(s);
  }
  return Array.from(map.entries());
}

function filterSpecs(specs: SpecOption[], q: string): SpecOption[] {
  const lq = q.toLowerCase();
  return specs.filter(
    (s) =>
      s.subsection.toLowerCase().includes(lq) ||
      s.domain.toLowerCase().includes(lq)
  );
}

// ── component ──────────────────────────────────────────────────────────────
/**
 * Searchable, keyboard-navigable subsection picker.
 * Replaces a bare <select> with dark-theme grouped options.
 */
export function SubsectionPicker({ specs, value, onChange }: SubsectionPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const triggerId = useId();

  const selected = specs.find((s) => s.id === value);
  const filtered = filterSpecs(specs, query);
  const groups = groupByDomain(filtered);

  // flat ordered list for keyboard nav
  const flatOptions: SpecOption[] = groups.flatMap(([, list]) => list);

  // ── open/close ────────────────────────────────────────────────────────
  const openList = useCallback(() => {
    setOpen(true);
    setCursor(-1);
    setTimeout(() => searchRef.current?.focus(), 0);
  }, []);

  const closeList = useCallback(() => {
    setOpen(false);
    setQuery("");
    setCursor(-1);
  }, []);

  const select = useCallback(
    (id: string) => {
      onChange(id);
      closeList();
    },
    [onChange, closeList]
  );

  // ── outside click / Escape ────────────────────────────────────────────
  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) closeList();
    }
    function handleKeyDown(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") closeList();
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, closeList]);

  // ── keyboard navigation inside the list ──────────────────────────────
  function handleSearchKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCursor((c) => Math.min(c + 1, flatOptions.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (cursor >= 0 && flatOptions[cursor]) {
        select(flatOptions[cursor].id);
      } else if (flatOptions.length === 1) {
        select(flatOptions[0].id);
      }
    }
  }

  // scroll active option into view
  useEffect(() => {
    if (cursor < 0 || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLLIElement>(
      `[data-idx="${cursor}"]`
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  // ── render ────────────────────────────────────────────────────────────
  return (
    <div ref={containerRef} className="relative">
      {/* trigger button */}
      <button
        id={triggerId}
        type="button"
        onClick={() => (open ? closeList() : openList())}
        className={[
          "input text-left flex items-center justify-between gap-2",
          "cursor-pointer select-none",
        ].join(" ")}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="truncate">
          {selected ? (
            <>
              <span
                className={`font-medium ${DOMAIN_ACCENT[selected.domain] ?? "text-gray-300"}`}
              >
                {selected.subsection}
              </span>
            </>
          ) : (
            <span className="text-gray-500">Pick a subsection…</span>
          )}
        </span>
        <svg
          className={`w-4 h-4 shrink-0 text-gray-500 transition-transform ${open ? "rotate-180" : ""}`}
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {/* dropdown panel */}
      {open && (
        <div
          className="absolute z-40 mt-1 w-full bg-panel border border-line rounded-xl shadow-xl overflow-hidden"
          role="dialog"
          aria-label="Choose subsection"
        >
          {/* search */}
          <div className="p-2 border-b border-line">
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setCursor(-1); }}
              onKeyDown={handleSearchKey}
              placeholder="Search subsections…"
              className="input text-sm"
              aria-label="Filter subsections"
            />
          </div>

          {/* options list */}
          <ul
            ref={listRef}
            role="listbox"
            aria-labelledby={triggerId}
            className="max-h-64 overflow-y-auto py-1"
          >
            {groups.length === 0 && (
              <li className="px-4 py-3 text-sm text-gray-500 text-center">
                No matches
              </li>
            )}
            {groups.map(([domain, list]) => {
              const accent = DOMAIN_ACCENT[domain] ?? "text-gray-400";
              const bg = DOMAIN_BG[domain] ?? "";
              return (
                <li key={domain}>
                  {/* group header */}
                  <div
                    className={`px-3 py-1.5 text-xs font-semibold uppercase tracking-wide ${accent} ${bg} select-none`}
                    aria-hidden="true"
                  >
                    {domain}
                  </div>
                  {/* options */}
                  <ul>
                    {list.map((s) => {
                      const idx = flatOptions.indexOf(s);
                      const isActive = cursor === idx;
                      const isSelected = s.id === value;
                      return (
                        <li
                          key={s.id}
                          role="option"
                          aria-selected={isSelected}
                          data-idx={idx}
                          onClick={() => select(s.id)}
                          className={[
                            "px-4 py-2 text-sm cursor-pointer flex items-center justify-between gap-2 transition-colors",
                            isActive ? "bg-white/10 text-white" : "text-gray-300 hover:bg-white/5",
                            isSelected ? "font-medium" : "",
                          ].join(" ")}
                        >
                          <span className="truncate">{s.subsection}</span>
                          {isSelected && (
                            <svg className={`w-4 h-4 shrink-0 ${accent}`} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                              <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z" clipRule="evenodd" />
                            </svg>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
