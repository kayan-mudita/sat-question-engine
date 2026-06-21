"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { RunRecord } from "@/lib/store";

interface SpecEntry {
  id: string;
  subsection: string;
  domain: string;
  status: string;
}

interface UsageData {
  used: number;
  limit: number;
  month: string;
  org: string;
  user: string;
}

function groupByDomain(specs: SpecEntry[]): Record<string, SpecEntry[]> {
  const out: Record<string, SpecEntry[]> = {};
  for (const s of specs) {
    (out[s.domain] ??= []).push(s);
  }
  return out;
}

function thisMonthRuns(runs: RunRecord[]): RunRecord[] {
  const month = new Date().toISOString().slice(0, 7);
  return runs.filter((r) => r.created_at.startsWith(month));
}

export default function Dashboard() {
  const [specs, setSpecs] = useState<SpecEntry[]>([]);
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [usage, setUsage] = useState<UsageData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const [specsRes, runsRes, usageRes] = await Promise.all([
        fetch("/api/specs"),
        fetch("/api/runs"),
        fetch("/api/usage"),
      ]);

      if (specsRes.ok) {
        const d = await specsRes.json();
        setSpecs(d.specs || []);
      }
      if (runsRes.ok) {
        const d = await runsRes.json();
        setRuns(d.runs || []);
      }
      if (usageRes.ok) {
        const d = await usageRes.json();
        setUsage(d);
      }
      setLoading(false);
    }
    load();
  }, []);

  const grouped = groupByDomain(specs);
  const domains = Object.keys(grouped).sort();
  const recentRuns = runs.slice(0, 20);
  const monthRuns = thisMonthRuns(runs);
  const monthItems = monthRuns.reduce((sum, r) => sum + r.count, 0);
  const monthPassed = monthRuns.reduce((sum, r) => sum + r.passed, 0);

  const passRate =
    monthItems > 0 ? Math.round((monthPassed / monthItems) * 100) : null;

  return (
    <div>
      {/* Top bar */}
      <div className="flex items-center justify-between mb-5">
        <h1 className="text-lg font-semibold">Dashboard</h1>
        <Link href="/library" className="btn-ghost text-xs">
          ← Library
        </Link>
      </div>

      {loading && (
        <div className="card p-8 text-center text-gray-400">Loading…</div>
      )}

      {!loading && (
        <div className="flex flex-col gap-6">
          {/* Stat cards row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="card p-4">
              <div className="text-xs text-gray-500 mb-1">Spec packs</div>
              <div className="text-2xl font-bold text-accent">{specs.length}</div>
              <div className="text-xs text-gray-600 mt-1">
                {domains.length} domain{domains.length !== 1 ? "s" : ""}
              </div>
            </div>

            <div className="card p-4">
              <div className="text-xs text-gray-500 mb-1">Total runs</div>
              <div className="text-2xl font-bold text-accent">{runs.length}</div>
              <div className="text-xs text-gray-600 mt-1">all time</div>
            </div>

            <div className="card p-4">
              <div className="text-xs text-gray-500 mb-1">This month items</div>
              <div className="text-2xl font-bold text-ok">{monthItems}</div>
              {usage && (
                <div className="text-xs text-gray-600 mt-1">
                  of {usage.limit.toLocaleString()} limit
                </div>
              )}
            </div>

            <div className="card p-4">
              <div className="text-xs text-gray-500 mb-1">Pass rate (month)</div>
              <div
                className={`text-2xl font-bold ${
                  passRate === null
                    ? "text-gray-600"
                    : passRate >= 80
                    ? "text-ok"
                    : passRate >= 60
                    ? "text-warn"
                    : "text-bad"
                }`}
              >
                {passRate !== null ? `${passRate}%` : "—"}
              </div>
              <div className="text-xs text-gray-600 mt-1">
                {monthPassed}/{monthItems} passed
              </div>
            </div>
          </div>

          {/* Usage bar */}
          {usage && (
            <div className="card p-4">
              <div className="flex items-center justify-between text-xs text-gray-400 mb-2">
                <span>
                  Usage — {usage.month} &middot; {usage.org}
                </span>
                <span>
                  {usage.used.toLocaleString()} / {usage.limit.toLocaleString()} items
                </span>
              </div>
              <div className="h-2 bg-white/5 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    usage.used / usage.limit > 0.9
                      ? "bg-bad"
                      : usage.used / usage.limit > 0.7
                      ? "bg-warn"
                      : "bg-ok"
                  }`}
                  style={{
                    width: `${Math.min(100, (usage.used / usage.limit) * 100).toFixed(1)}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Coverage by domain */}
          <div className="card p-4">
            <h2 className="text-sm font-semibold mb-3 text-gray-200">
              Spec coverage by domain
            </h2>
            {specs.length === 0 ? (
              <div className="text-sm text-gray-500">No spec packs found.</div>
            ) : (
              <div className="flex flex-col gap-4">
                {domains.map((domain) => {
                  const items = grouped[domain];
                  return (
                    <div key={domain}>
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-xs font-medium text-gray-300">
                          {domain}
                        </span>
                        <span className="pill bg-white/5 text-gray-400">
                          {items.length}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {items.map((s) => (
                          <span
                            key={s.id}
                            className={`pill ${
                              s.status === "ready"
                                ? "bg-accent/15 text-accent"
                                : "bg-bad/15 text-bad"
                            }`}
                          >
                            {s.subsection}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recent runs table */}
          <div className="card p-4">
            <h2 className="text-sm font-semibold mb-3 text-gray-200">
              Recent generation runs
            </h2>
            {recentRuns.length === 0 ? (
              <div className="text-sm text-gray-500">No runs yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-line text-gray-500">
                      <th className="pb-2 pr-4 font-medium">Subsection</th>
                      <th className="pb-2 pr-4 font-medium text-right">Count</th>
                      <th className="pb-2 pr-4 font-medium text-right">Passed</th>
                      <th className="pb-2 pr-4 font-medium text-right">Pass %</th>
                      <th className="pb-2 font-medium text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentRuns.map((r) => {
                      const pct =
                        r.count > 0
                          ? Math.round((r.passed / r.count) * 100)
                          : null;
                      return (
                        <tr
                          key={r.id}
                          className="border-b border-line/50 last:border-0 hover:bg-white/[0.02]"
                        >
                          <td className="py-2 pr-4 text-gray-200">
                            {r.subsection_id}
                          </td>
                          <td className="py-2 pr-4 text-right text-gray-300">
                            {r.count}
                          </td>
                          <td className="py-2 pr-4 text-right text-gray-300">
                            {r.passed}
                          </td>
                          <td className="py-2 pr-4 text-right">
                            {pct !== null ? (
                              <span
                                className={
                                  pct >= 80
                                    ? "text-ok"
                                    : pct >= 60
                                    ? "text-warn"
                                    : "text-bad"
                                }
                              >
                                {pct}%
                              </span>
                            ) : (
                              <span className="text-gray-600">—</span>
                            )}
                          </td>
                          <td className="py-2 text-right text-gray-500">
                            {new Date(r.created_at).toLocaleDateString(
                              undefined,
                              { month: "short", day: "numeric" }
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
