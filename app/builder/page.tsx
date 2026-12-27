"use client";
import { useEffect, useMemo, useState, useRef } from "react";
import { QuestionCard } from "@/components/QuestionCard";
import { generationPlan, type GenerationSlot } from "@/lib/generation-plan";
import type { Item } from "@/lib/specpack";

// ── types ──────────────────────────────────────────────────────────────────
interface SpecMeta { id: string; subsection: string; domain: string; test: string; status: string; }

interface Row {
  id: string;           // local uid
  subsection_id: string;
  count: number;
  /** filled in after generate */
  error?: string;
}

interface BuiltItem extends Item {
  _subsection: string;  // which row generated it
}

type RowProgress = Record<string, { done: number; total: number; err?: string }>;

// ── constants ──────────────────────────────────────────────────────────────
const CHUNK = 1;

const domainColor: Record<string, string> = {
  "Algebra": "text-accent",
  "Advanced Math": "text-accent2",
  "Geometry and Trigonometry": "text-ok",
  "Problem-Solving and Data Analysis": "text-warn",
};

/** All Algebra spec IDs × 3 each */
const ALGEBRA_MODULE: { id: string; count: number }[] = [
  { id: "alg-linear-eq-one-var",  count: 3 },
  { id: "alg-linear-eq-two-var",  count: 3 },
  { id: "alg-linear-functions",   count: 3 },
  { id: "alg-linear-inequalities",count: 3 },
  { id: "alg-systems-linear-eq",  count: 3 },
];

/** One row per domain — balanced 2 each (19 subsections → 19 rows × 2 = 38 items) */
const FULL_MATH_SAMPLER: { id: string; count: number }[] = [
  { id: "alg-linear-eq-one-var",          count: 2 },
  { id: "alg-linear-eq-two-var",          count: 2 },
  { id: "alg-linear-functions",           count: 2 },
  { id: "alg-linear-inequalities",        count: 2 },
  { id: "alg-systems-linear-eq",          count: 2 },
  { id: "adv-equivalent-expressions",     count: 2 },
  { id: "adv-nonlinear-eq-systems",       count: 2 },
  { id: "adv-nonlinear-functions",        count: 2 },
  { id: "geo-area-volume",                count: 2 },
  { id: "geo-circles",                    count: 2 },
  { id: "geo-lines-angles-triangles",     count: 2 },
  { id: "geo-right-triangles-trig",       count: 2 },
  { id: "psda-evaluating-statistical-claims", count: 2 },
  { id: "psda-one-variable-data",         count: 2 },
  { id: "psda-percentages",               count: 2 },
  { id: "psda-probability",               count: 2 },
  { id: "psda-ratios-rates-proportions-units", count: 2 },
  { id: "psda-sample-stats-margin-error", count: 2 },
  { id: "psda-two-variable-data",         count: 2 },
];

// ── helpers ────────────────────────────────────────────────────────────────
let _uid = 0;
function uid() { return `row-${++_uid}`; }

function makeRow(subsection_id: string, count: number): Row {
  return { id: uid(), subsection_id, count };
}

function renumberAll(items: BuiltItem[]): BuiltItem[] {
  return items.map((it, i) => ({
    ...it,
    item_id: `${(it.item_id.split("-")[0] || "ITEM")}-${String(i + 1).padStart(3, "0")}`,
  }));
}

// ── component ──────────────────────────────────────────────────────────────
export default function BuilderPage() {
  const [specs, setSpecs] = useState<SpecMeta[]>([]);
  const [rows, setRows] = useState<Row[]>([makeRow("alg-linear-eq-one-var", 3)]);

  // global settings
  const [mc, setMc] = useState(70);
  const [easy, setEasy] = useState(25);
  const [hard, setHard] = useState(25);
  const medium = Math.max(0, 100 - easy - hard);

  // build state
  const [building, setBuilding] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);
  useEffect(() => () => controllerRef.current?.abort(), []);
  const [rowProgress, setRowProgress] = useState<RowProgress>({});
  const [builtItems, setBuiltItems] = useState<BuiltItem[]>([]);
  const [showAnswers, setShowAnswers] = useState(true);
  const [buildErrors, setBuildErrors] = useState<string[]>([]);

  // fetch specs
  useEffect(() => {
    fetch("/api/specs")
      .then((r) => r.json())
      .then((d: { specs: SpecMeta[] }) => setSpecs(d.specs || []));
  }, []);

  const specMap = useMemo(() => {
    const m: Record<string, SpecMeta> = {};
    specs.forEach((s) => (m[s.id] = s));
    return m;
  }, [specs]);

  const byDomain = useMemo(
    () => specs.reduce<Record<string, SpecMeta[]>>((acc, s) => { (acc[s.domain] ??= []).push(s); return acc; }, {}),
    [specs]
  );

  // ── row CRUD ──────────────────────────────────────────────────────────────
  function addRow() {
    const first = specs[0];
    setRows((prev) => [...prev, makeRow(first?.id ?? "", 3)]);
  }

  function updateRow(id: string, patch: Partial<Row>) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  function removeRow(id: string) {
    setRows((prev) => prev.filter((r) => r.id !== id));
  }

  // ── quick-fill presets ────────────────────────────────────────────────────
  function applyAlgebraModule() {
    setRows(ALGEBRA_MODULE.filter((x) => specMap[x.id]).map((x) => makeRow(x.id, x.count)));
  }

  function applyFullMathSampler() {
    setRows(FULL_MATH_SAMPLER.filter((x) => specMap[x.id]).map((x) => makeRow(x.id, x.count)));
  }

  function clearRows() {
    setRows([makeRow(specs[0]?.id ?? "", 3)]);
  }

  // ── running totals ────────────────────────────────────────────────────────
  const totalCount = rows.reduce((s, r) => s + r.count, 0);

  const domainBreakdown = useMemo(() => {
    const b: Record<string, number> = {};
    rows.forEach((r) => {
      const domain = specMap[r.subsection_id]?.domain ?? "Unknown";
      b[domain] = (b[domain] ?? 0) + r.count;
    });
    return b;
  }, [rows, specMap]);

  // ── stream parser (matches /api/generate keepalive convention) ────────────
  async function generateChunk(
    subsection_id: string,
    want: number, slot: GenerationSlot, signal: AbortSignal
  ): Promise<{ items: Item[]; subsection: string; error?: string }> {
    let r: Response;
    try {
      r = await fetch("/api/generate", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, signal,
        body: JSON.stringify({
          subsection_id,
          count: want,
          mc_pct: mc,
          difficulty_mix: { easy, medium, hard },
          constraints: { tiers: [slot.tier], formats: [slot.format] },
        }),
      });
    } catch (e: unknown) {
      return { items: [], subsection: "", error: (e as Error).message };
    }

    const text = await r.text();
    // Last non-empty newline-delimited line is the result JSON
    const line =
      text
        .trim()
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
        .pop() ?? "";

    let d: { ok?: boolean; error?: string; items?: Item[]; subsection?: string };
    try {
      d = JSON.parse(line);
    } catch {
      return {
        items: [],
        subsection: "",
        error: r.status === 504 ? "Timed out — try again." : `Server error (${r.status})`,
      };
    }
    if (d.ok === false || d.error) return { items: [], subsection: "", error: d.error ?? "failed" };
    return { items: d.items ?? [], subsection: d.subsection ?? "" };
  }

  // ── build test ────────────────────────────────────────────────────────────
  async function buildTest() {
    setBuilding(true);
    const controller = new AbortController();
    controllerRef.current = controller;
    setBuiltItems([]);
    setBuildErrors([]);
    setRowProgress({});

    const allItems: BuiltItem[] = [];
    const errors: string[] = [];

    for (const row of rows) {
      if (controller.signal.aborted) break;

      const meta = specMap[row.subsection_id];
      const label = meta?.subsection ?? row.subsection_id;
      let rowDone = 0;
      let remaining = row.count;
      let failed = false;
      let attempts = 0;
      const plan = generationPlan(row.count, { easy, medium, hard }, mc, meta?.test === "Reading and Writing");

      setRowProgress((prev) => ({
        ...prev,
        [row.id]: { done: 0, total: row.count },
      }));

      while (remaining > 0 && !controller.signal.aborted && attempts++ < row.count * 4 + 6) {
        const want = Math.min(CHUNK, remaining);

        setRowProgress((prev) => ({
          ...prev,
          [row.id]: { done: rowDone, total: row.count },
        }));

        const res = await generateChunk(row.subsection_id, want, plan[rowDone], controller.signal);

        if (res.error) {
          if (controller.signal.aborted) break;
          errors.push(`${label}: ${res.error}`);
          failed = true;
          setRowProgress((prev) => ({
            ...prev,
            [row.id]: { done: rowDone, total: row.count, err: res.error },
          }));
          break;
        }

        const subsection = res.subsection || label;
        const tagged: BuiltItem[] = res.items.map((it) => ({ ...it, subsection_id: row.subsection_id, _subsection: subsection }));
        allItems.push(...tagged);
        rowDone += res.items.length;
        remaining -= res.items.length;

        // Renumber and surface live
        setBuiltItems(renumberAll([...allItems]));
        setRowProgress((prev) => ({
          ...prev,
          [row.id]: { done: rowDone, total: row.count, err: failed ? prev[row.id]?.err : undefined },
        }));
      }

      if (remaining > 0 && !controller.signal.aborted && !failed) {
        errors.push(`${label}: only ${rowDone}/${row.count} acceptable items returned`);
      }
      if (!failed) {
        setRowProgress((prev) => ({
          ...prev,
          [row.id]: { done: rowDone, total: row.count },
        }));
      }
    }

    setBuildErrors(errors);
    setBuilding(false);
  }

  // ── save / worksheet ──────────────────────────────────────────────────────
  async function saveBank() {
    const name = prompt(
      "Name this mixed test:",
      `Mixed practice — ${new Date().toLocaleDateString()}`
    );
    if (!name) return;
    const r = await fetch("/api/banks", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name,
        subsection_id: "mixed",
        items: builtItems,
        params: { mc, easy, medium, hard, rows: rows.map((r) => ({ id: r.subsection_id, count: r.count })) },
      }),
    });
    alert(r.ok ? "Saved to Library." : "Save failed.");
  }

  function openWorksheet() {
    sessionStorage.setItem(
      "worksheet_items",
      JSON.stringify({ items: builtItems, subsection: "Mixed practice" })
    );
    window.open("/worksheet?src=session&edition=student");
  }

  // ── render ────────────────────────────────────────────────────────────────
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-6">
      {/* ── LEFT PANEL ─────────────────────────────────────────────────── */}
      <aside className="card p-4 h-fit lg:sticky lg:top-4 space-y-5">
        <div>
          <h2 className="font-semibold text-sm mb-1">Mixed-Test Builder</h2>
          <p className="text-xs text-gray-500">
            Add subsection rows, set difficulty, then Build.
          </p>
        </div>

        {/* Quick-fill */}
        <div>
          <label className="label">Quick fill</label>
          <div className="flex flex-wrap gap-1">
            <button className="btn-ghost text-xs" onClick={applyAlgebraModule}>
              Algebra module
            </button>
            <button className="btn-ghost text-xs" onClick={applyFullMathSampler}>
              Full Math sampler
            </button>
            <button className="btn-ghost text-xs text-bad/70 hover:text-bad" onClick={clearRows}>
              Clear
            </button>
          </div>
        </div>

        {/* Row list */}
        <div className="space-y-2">
          <label className="label">Subsection rows</label>
          {rows.map((row) => (
            <RowEditor
              key={row.id}
              row={row}
              byDomain={byDomain}
              specMap={specMap}
              progress={rowProgress[row.id]}
              onChange={(patch) => updateRow(row.id, patch)}
              onRemove={() => removeRow(row.id)}
            />
          ))}
          <button className="btn-ghost text-xs w-full" onClick={addRow}>
            + Add row
          </button>
        </div>

        {/* Totals */}
        <div className="rounded-lg bg-ink border border-line px-3 py-2 text-xs space-y-1">
          <div className="flex justify-between font-medium">
            <span className="text-gray-400">Total questions</span>
            <span className="text-white">{totalCount}</span>
          </div>
          {Object.entries(domainBreakdown).map(([dom, n]) => (
            <div key={dom} className="flex justify-between">
              <span className={domainColor[dom] ?? "text-gray-500"}>{dom}</span>
              <span className="text-gray-300">{n}</span>
            </div>
          ))}
        </div>

        {/* Global difficulty */}
        <div className="space-y-2">
          <label className="label">Global difficulty (all rows)</label>
          <div className="text-xs text-gray-400">MC% — {mc}% MC · {100 - mc}% grid-in</div>
          <input
            type="range" min={0} max={100} step={5} value={mc}
            onChange={(e) => setMc(+e.target.value)}
            className="w-full"
          />
          <div className="text-xs text-gray-400">Easy {easy}%</div>
          <input
            type="range" min={0} max={100} step={5} value={easy}
            onChange={(e) => setEasy(Math.min(+e.target.value, 100 - hard))}
            className="w-full accent-green-500"
          />
          <div className="text-xs text-gray-400">Hard {hard}%</div>
          <input
            type="range" min={0} max={100} step={5} value={hard}
            onChange={(e) => setHard(Math.min(+e.target.value, 100 - easy))}
            className="w-full accent-red-500"
          />
          <div className="text-xs text-gray-500">Medium auto = {medium}%</div>
        </div>

        {/* Build / stop */}
        {!building ? (
          <button
            className="btn-primary w-full"
            disabled={rows.length === 0 || totalCount === 0}
            onClick={buildTest}
          >
            Build test ({totalCount} items)
          </button>
        ) : (
          <button className="btn-ghost w-full" onClick={() => controllerRef.current?.abort()}>
            Stop
          </button>
        )}

        {buildErrors.length > 0 && (
          <div className="text-xs text-bad/90 space-y-0.5">
            {buildErrors.map((e, i) => <div key={i}>⚠ {e}</div>)}
          </div>
        )}
      </aside>

      {/* ── RIGHT PANEL ────────────────────────────────────────────────── */}
      <section>
        {/* Toolbar (sticky once items exist) */}
        {(builtItems.length > 0 || building) && (
          <div className="flex flex-wrap items-center gap-3 mb-4 sticky top-0 z-10 bg-ink/80 backdrop-blur py-2">
            <h2 className="font-semibold">
              Mixed practice
              {builtItems.length > 0 && (
                <span className="ml-2 text-gray-400 font-normal text-sm">
                  ({builtItems.length} items)
                </span>
              )}
            </h2>

            {building && (
              <BuildProgress rows={rows} specMap={specMap} rowProgress={rowProgress} />
            )}

            <label className="text-xs text-gray-400 flex items-center gap-1 ml-auto">
              <input
                type="checkbox"
                checked={showAnswers}
                onChange={(e) => setShowAnswers(e.target.checked)}
              />{" "}
              answer key
            </label>

            <button
              className="btn-ghost"
              disabled={!builtItems.length}
              onClick={saveBank}
            >
              Save
            </button>
            <button
              className="btn-ghost"
              disabled={!builtItems.length}
              onClick={openWorksheet}
            >
              Open worksheet
            </button>
            <button
              className="btn-ghost"
              disabled={!builtItems.length}
              onClick={() => window.print()}
            >
              Print
            </button>
          </div>
        )}

        {/* Empty state */}
        {!builtItems.length && !building && (
          <div className="card p-10 text-center text-gray-400 space-y-3">
            <div className="text-lg">Assemble a multi-subsection practice test</div>
            <p className="text-sm text-gray-500 max-w-md mx-auto">
              Add rows on the left — pick a subsection and a count per row. Use Quick Fill for
              instant presets. Set difficulty, then Build test. Items from each row are generated
              live and numbered sequentially across the full set.
            </p>
          </div>
        )}

        {/* Question cards */}
        <div className="space-y-3">
          {builtItems.map((it, i) => (
            <div key={it.item_id}>
              {/* Subsection divider */}
              {(i === 0 || builtItems[i - 1]._subsection !== it._subsection) && (
                <div className="flex items-center gap-2 mt-4 mb-2">
                  <span className="text-xs font-semibold text-gray-400 uppercase tracking-wide">
                    {it._subsection}
                  </span>
                  <div className="flex-1 border-t border-line" />
                </div>
              )}
              <QuestionCard item={it} index={i} showAnswer={showAnswers} />
            </div>
          ))}
          {building && (
            <div className="card p-6 text-center text-gray-500 animate-pulse">
              Generating & verifying…
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

// ── sub-components ─────────────────────────────────────────────────────────

interface RowEditorProps {
  row: Row;
  byDomain: Record<string, SpecMeta[]>;
  specMap: Record<string, SpecMeta>;
  progress?: { done: number; total: number; err?: string };
  onChange: (patch: Partial<Row>) => void;
  onRemove: () => void;
}

function RowEditor({ row, byDomain, specMap, progress, onChange, onRemove }: RowEditorProps) {
  const meta = specMap[row.subsection_id];

  return (
    <div className="flex items-start gap-2 rounded-lg border border-line bg-ink px-2 py-2">
      {/* Subsection select */}
      <select
        className="input flex-1 min-w-0 text-xs py-1"
        value={row.subsection_id}
        onChange={(e) => onChange({ subsection_id: e.target.value })}
      >
        {Object.entries(byDomain).map(([dom, list]) => (
          <optgroup key={dom} label={dom}>
            {list.map((s) => (
              <option key={s.id} value={s.id}>
                {s.subsection}
              </option>
            ))}
          </optgroup>
        ))}
      </select>

      {/* Count spinner */}
      <input
        type="number"
        min={1}
        max={10}
        value={row.count}
        onChange={(e) => onChange({ count: Math.max(1, Math.min(10, +e.target.value || 1)) })}
        className="input w-14 text-xs py-1 text-center"
      />

      {/* Remove */}
      <button
        className="btn-ghost text-xs px-2 py-1 text-bad/70 hover:text-bad"
        onClick={onRemove}
        title="Remove row"
      >
        ✕
      </button>

      {/* Progress pip */}
      {progress && (
        <div className="w-full col-span-full mt-1 text-xs">
          {progress.err ? (
            <span className="text-bad">{progress.err}</span>
          ) : (
            <span className={domainColor[meta?.domain ?? ""] ?? "text-gray-500"}>
              {meta?.subsection ?? row.subsection_id}: {progress.done}/{progress.total}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

interface BuildProgressProps {
  rows: Row[];
  specMap: Record<string, SpecMeta>;
  rowProgress: RowProgress;
}

function BuildProgress({ rows, specMap, rowProgress }: BuildProgressProps) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-400">
      {rows.map((r) => {
        const p = rowProgress[r.id];
        const label = specMap[r.subsection_id]?.subsection ?? r.subsection_id;
        if (!p) return null;
        return (
          <span
            key={r.id}
            className={p.err ? "text-bad" : p.done >= p.total ? "text-ok" : "text-gray-400"}
          >
            {label}: {p.done}/{p.total}
            {p.err ? " ✕" : p.done >= p.total ? " ✓" : "…"}
          </span>
        );
      })}
    </div>
  );
}
