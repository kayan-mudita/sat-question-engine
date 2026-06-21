"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { Bank } from "@/lib/store";
import type { Item, Tier } from "@/lib/specpack";
import { QuestionCard } from "@/components/QuestionCard";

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
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [showAnswer, setShowAnswer] = useState<Record<string, boolean>>({});
  const [exporting, setExporting] = useState<Record<string, boolean>>({});
  const [exportError, setExportError] = useState<Record<string, string>>({});

  async function load() {
    setLoading(true);
    const r = await fetch("/api/banks");
    const d = await r.json();
    setBanks(d.banks || []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function del(id: string) {
    if (!confirm("Delete this set?")) return;
    await fetch(`/api/banks?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    load();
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

      {loading && <div className="card p-8 text-center text-gray-400">Loading…</div>}
      {!loading && !banks.length && (
        <div className="card p-10 text-center text-gray-500">No saved sets yet.</div>
      )}

      <div className="flex flex-col gap-4">
        {banks.map((b) => {
          const tiers = tierBreakdown(b.items);
          const tags = subsections(b.items);
          const isOpen = !!expanded[b.id];
          const showAns = !!showAnswer[b.id];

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
                      {b.subsection_id} &middot;{" "}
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
                  <span className="pill bg-white/5 text-gray-300">{b.items.length} items</span>
                  {tags.map((t) => (
                    <span key={t} className="pill bg-accent2/15 text-accent2">
                      {t}
                    </span>
                  ))}
                  {(["Easy", "Medium", "Hard"] as Tier[]).map((tier) =>
                    tiers[tier] > 0 ? (
                      <span key={tier} className={`pill ${tierColors[tier]}`}>
                        {tiers[tier]} {tier}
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
                  {b.items.map((item, idx) => (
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
