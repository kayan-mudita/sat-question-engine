"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { Bank } from "@/lib/store";
import type { Item, Tier, Format } from "@/lib/specpack";
import { QuestionCard } from "@/components/QuestionCard";
import { matchesQuery, hasHardConstraint, type GenConstraints } from "@/lib/constraints";
import { MultiSelect } from "@/components/MultiSelect";

const tierColors: Record<Tier, string> = {
  Easy: "bg-ok/20 text-ok",
  Medium: "bg-warn/20 text-warn",
  Hard: "bg-bad/20 text-bad",
};

function tierBreakdown(items: Item[]): Record<Tier, number> {
  const counts: Record<Tier, number> = { Easy: 0, Medium: 0, Hard: 0 };
  for (const it of items) {
    if (it.tier in counts) counts[it.tier]++;
  }
  return counts;
}

function subsections(items: Item[]): string[] {
  // Pull unique type_tags as a proxy for subsection variety
  return [...new Set(items.map((i) => i.type_tag))].slice(0, 3);
}

export default function Library() {
  const [banks, setBanks] = useState<Bank[]>([]);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [showAnswer, setShowAnswer] = useState<Record<string, boolean>>({});
  const [exporting, setExporting] = useState<Record<string, boolean>>({});
  const [exportError, setExportError] = useState<Record<string, string>>({});
  // Map subsection id -> readable name (e.g. "geo-circles" -> "Circles").
  const [specNames, setSpecNames] = useState<Record<string, string>>({});

  // Search filters
  const [kw, setKw] = useState("");
  const [fmt, setFmt] = useState<Set<Format>>(new Set());
  const [tiers, setTiers] = useState<Set<Tier>>(new Set());
  const [hasImg, setHasImg] = useState(false);
  const [subFilter, setSubFilter] = useState("all");

  const constraints = useMemo<GenConstraints | undefined>(() => {
    const c: GenConstraints = {};
    if (hasImg) c.figure = "required";
    if (fmt.size) c.formats = [...fmt];
    if (tiers.size) c.tiers = [...tiers];
    if (kw.trim()) c.keyword = kw.trim();
    return Object.keys(c).length ? c : undefined;
  }, [hasImg, fmt, tiers, kw]);

  const filtersActive = hasHardConstraint(constraints) || !!constraints?.keyword || subFilter !== "all";

  const subName = (id: string) => specNames[id] ?? id;

  // Distinct subsections present, for the subsection dropdown, sorted by readable name.
  const subsectionIds = useMemo(
    () => [...new Set(banks.map((b) => b.subsection_id))].sort((a, b) => subName(a).localeCompare(subName(b))),
    [banks, specNames],
  );

  // Apply filters: per bank, the items that match; banks with no match are hidden.
  const filteredBanks = useMemo(() => {
    return banks
      .filter((b) => subFilter === "all" || b.subsection_id === subFilter)
      .map((b) => ({ bank: b, matched: b.items.filter((it) => matchesQuery(it, constraints)) }))
      .filter((x) => !filtersActive || x.matched.length > 0);
  }, [banks, constraints, subFilter, filtersActive]);

  const matchCount = useMemo(
    () => filteredBanks.reduce((n, x) => n + x.matched.length, 0),
    [filteredBanks],
  );

  async function load() {
    setLoading(true);
    try {
      const r = await fetch("/api/banks");
      if (!r.ok) throw new Error("Library is temporarily unavailable. Your saved sets have not been deleted.");
      const d = await r.json().catch(() => ({} as { banks?: Bank[] }));
      setBanks(Array.isArray(d.banks) ? d.banks : []);
      setLoadError("");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load library");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    fetch("/api/specs")
      .then((r) => r.json())
      .then((d) => setSpecNames(Object.fromEntries((d.specs || []).map((s: any) => [s.id, s.subsection]))))
      .catch(() => {});
  }, []);

  async function del(id: string) {
    if (!confirm("Delete this set?")) return;
    await fetch(`/api/banks?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    load();
  }

  async function shareQuiz(id: string) {
    try {
      const response = await fetch("/api/assignments", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ bank_id: id }) });
      if (!response.ok) throw new Error("Could not create quiz link");
      const { url } = await response.json();
      prompt("Share this quiz-only link (expires in 7 days):", new URL(url, window.location.origin).href);
    } catch { setLoadError("Could not create quiz link. Please retry."); }
  }

  function toggleExpand(id: string) {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function toggleAnswers(id: string) {
    setShowAnswer((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  async function exportBank(id: string) {
    setExporting((prev) => ({ ...prev, [id]: true }));
    setExportError((prev) => ({ ...prev, [id]: "" }));
    try {
      const r = await fetch(`/api/export?id=${encodeURIComponent(id)}`);
      if (!r.ok) {
        const text = await r.text();
        setExportError((prev) => ({ ...prev, [id]: text || "Export failed" }));
        return;
      }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `bank-${id}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setExportError((prev) => ({ ...prev, [id]: String(e) }));
    } finally {
      setExporting((prev) => ({ ...prev, [id]: false }));
    }
  }

  return (
    <div>
      {/* Top bar: title + dashboard link */}
      <div className="flex items-center justify-between mb-5">
        <h1 className="text-lg font-semibold">Library</h1>
        <Link href="/dashboard" className="btn-ghost text-xs">
          Dashboard →
        </Link>
      </div>

      {/* Search / filter bar */}
      {!loading && banks.length > 0 && (
        <div className="card p-3 mb-4 flex flex-wrap items-end gap-2">
          <input
            className="input text-sm flex-1 min-w-[160px]"
            placeholder="Search question text, options, topic…"
            value={kw}
            onChange={(e) => setKw(e.target.value)}
          />
          <select className="input text-sm w-auto self-end" value={subFilter} onChange={(e) => setSubFilter(e.target.value)}>
            <option value="all">All subsections</option>
            {subsectionIds.map((id) => <option key={id} value={id}>{subName(id)}</option>)}
          </select>
          <MultiSelect<Format>
            label="Format"
            className="w-40"
            options={[{ value: "MC", label: "Multiple choice" }, { value: "SPR", label: "Grid-in (SPR)" }]}
            selected={fmt}
            onChange={setFmt}
          />
          <MultiSelect<Tier>
            label="Difficulty"
            className="w-40"
            options={[{ value: "Easy", label: "Easy" }, { value: "Medium", label: "Medium" }, { value: "Hard", label: "Hard" }]}
            selected={tiers}
            onChange={setTiers}
          />
          <label className="flex items-center gap-1.5 text-xs cursor-pointer select-none self-end pb-2">
            <input type="checkbox" className="accent-accent" checked={hasImg} onChange={(e) => setHasImg(e.target.checked)} />
            Has image
          </label>
          {filtersActive && (
            <div className="flex items-center gap-2 self-end pb-2">
              <span className="text-xs text-gray-400">{matchCount} match</span>
              <button className="text-xs text-gray-500 hover:text-white" onClick={() => { setKw(""); setFmt(new Set()); setTiers(new Set()); setHasImg(false); setSubFilter("all"); }}>clear</button>
            </div>
          )}
        </div>
      )}

      {loading && <div className="card p-8 text-center text-gray-400">Loading…</div>}
      {loadError && <p role="alert" className="card p-4 text-bad">{loadError}</p>}
      {!loading && !loadError && !banks.length && (
        <div className="card p-10 text-center text-gray-500">No saved sets yet.</div>
      )}
      {!loading && banks.length > 0 && !filteredBanks.length && (
        <div className="card p-10 text-center text-gray-500">No questions match these filters.</div>
      )}

      <div className="flex flex-col gap-4">
        {filteredBanks.map(({ bank: b, matched }) => {
          const tierCounts = tierBreakdown(b.items);
          const tags = subsections(b.items);
          const isOpen = !!expanded[b.id];
          const showAns = !!showAnswer[b.id];
          const previewItems = filtersActive ? matched : b.items;

          return (
            <div key={b.id} className="card">
              {/* Bank header — clickable to expand */}
              <button
                className="w-full text-left px-4 pt-4 pb-3 focus:outline-none"
                onClick={() => toggleExpand(b.id)}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{b.name}</div>
                    <div className="text-xs text-gray-500 mt-0.5">
                      {subName(b.subsection_id)} &middot;{" "}
                      {new Date(b.created_at).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </div>
                  </div>
                  <span className="text-gray-600 text-sm mt-0.5 shrink-0">
                    {isOpen ? "▲" : "▼"}
                  </span>
                </div>

                {/* Stats row */}
                <div className="flex flex-wrap items-center gap-2 mt-2">
                  <span className="pill bg-white/5 text-gray-300">
                    {filtersActive ? `${matched.length} of ${b.items.length} items` : `${b.items.length} items`}
                  </span>
                  {tags.map((t) => (
                    <span key={t} className="pill bg-accent2/15 text-accent2">
                      {t}
                    </span>
                  ))}
                  {(["Easy", "Medium", "Hard"] as Tier[]).map((tier) =>
                    tierCounts[tier] > 0 ? (
                      <span key={tier} className={`pill ${tierColors[tier]}`}>
                        {tierCounts[tier]} {tier}
                      </span>
                    ) : null
                  )}
                </div>
              </button>

              {/* Action row */}
              <div className="px-4 pb-3 flex gap-2 border-t border-line pt-3">
                <button
                  className="btn-ghost text-xs"
                  onClick={() => exportBank(b.id)}
                  disabled={!!exporting[b.id]}
                >
                  {exporting[b.id] ? "Exporting…" : "Export XLSX"}
                </button>
                <a className="btn-ghost text-xs" href={`/worksheet?bank=${encodeURIComponent(b.id)}&edition=student`} target="_blank" rel="noreferrer">Worksheet</a>
                <a className="btn-ghost text-xs" href={`/worksheet?bank=${encodeURIComponent(b.id)}&edition=teacher`} target="_blank" rel="noreferrer">Teacher PDF</a>
                <a className="btn-ghost text-xs text-accent" href={`/quiz?bank=${encodeURIComponent(b.id)}`}>Practice</a>
                <button className="btn-ghost text-xs" onClick={() => shareQuiz(b.id)}>Share quiz</button>
                {isOpen && (
                  <button
                    className="btn-ghost text-xs"
                    onClick={() => toggleAnswers(b.id)}
                  >
                    {showAns ? "Hide answers" : "Show answers"}
                  </button>
                )}
                <button
                  className="btn-ghost text-xs text-bad/80 hover:text-bad ml-auto"
                  onClick={() => del(b.id)}
                >
                  Delete
                </button>
              </div>

              {exportError[b.id] && (
                <div className="px-4 pb-3 text-xs text-bad">{exportError[b.id]}</div>
              )}

              {/* Expanded item preview */}
              {isOpen && (
                <div className="px-4 pb-4 border-t border-line pt-3 flex flex-col gap-3">
                  {previewItems.map((item, idx) => (
                    <QuestionCard
                      key={item.item_id}
                      item={item}
                      index={idx}
                      showAnswer={showAns}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
