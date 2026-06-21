"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

// ─── Types ──────────────────────────────────────────────────────────────────

interface Overall {
  total_attempts: number;
  total_questions: number;
  accuracy: number;
}

interface SubsectionStat {
  subsection_id: string;
  attempts: number;
  questions: number;
  correct: number;
  accuracy: number;
}

interface TierStat {
  questions: number;
  correct: number;
  accuracy: number;
}

interface TypeStat {
  subsection_id: string;
  type_tag: string;
  count: number;
  correct: number;
  accuracy: number;
}

interface RecentAttempt {
  id: string;
  bank_name: string;
  student: string;
  correct: number;
  total: number;
  pct: number;
  date: string;
}

interface AnalyticsData {
  overall: Overall;
  by_subsection: SubsectionStat[];
  by_tier: Record<"Easy" | "Medium" | "Hard", TierStat>;
  by_type: TypeStat[];
  recent: RecentAttempt[];
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function accuracyColor(pct: number): string {
  if (pct < 50) return "text-bad";
  if (pct < 75) return "text-warn";
  return "text-ok";
}

function barColor(pct: number): string {
  if (pct < 50) return "bg-bad";
  if (pct < 75) return "bg-warn";
  return "bg-ok";
}

function AccuracyBar({ pct }: { pct: number }) {
  return (
    <div className="flex items-center gap-2 min-w-[120px]">
      <div className="flex-1 h-1.5 bg-white/5 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${barColor(pct)}`}
          style={{ width: `${Math.min(100, pct)}%` }}
        />
      </div>
      <span className={`text-xs font-medium w-8 text-right ${accuracyColor(pct)}`}>
        {pct}%
      </span>
    </div>
  );
}

// ─── Page ───────────────────────────────────────────────────────────────────

export default function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/analytics")
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<AnalyticsData>;
      })
      .then((d) => {
        setData(d);
        setLoading(false);
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : "Failed to load analytics");
        setLoading(false);
      });
  }, []);

  const isEmpty =
    !loading && !error && data && data.overall.total_attempts === 0;

  return (
    <div>
      {/* Top bar */}
      <div className="flex items-center justify-between mb-5">
        <h1 className="text-lg font-semibold">Analytics</h1>
        <Link href="/dashboard" className="btn-ghost text-xs">
          ← Dashboard
        </Link>
      </div>

      {loading && (
        <div className="card p-8 text-center text-gray-400">Loading…</div>
      )}

      {error && (
        <div className="card p-6 text-center text-bad text-sm">{error}</div>
      )}

      {isEmpty && (
        <div className="card p-10 text-center text-gray-400">
          <div className="text-2xl mb-2">📊</div>
          <div className="text-sm">
            No quiz attempts yet — assign a set in Student mode to start
            collecting analytics.
          </div>
        </div>
      )}

      {!loading && !error && data && data.overall.total_attempts > 0 && (
        <div className="flex flex-col gap-6">
          {/* ── Stat cards ────────────────────────────────────────────────── */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="card p-4">
              <div className="text-xs text-gray-500 mb-1">Total attempts</div>
              <div className="text-2xl font-bold text-accent">
                {data.overall.total_attempts.toLocaleString()}
              </div>
            </div>

            <div className="card p-4">
              <div className="text-xs text-gray-500 mb-1">Questions answered</div>
              <div className="text-2xl font-bold text-accent">
                {data.overall.total_questions.toLocaleString()}
              </div>
            </div>

            <div className="card p-4 col-span-2 sm:col-span-1">
              <div className="text-xs text-gray-500 mb-1">Overall accuracy</div>
              <div
                className={`text-2xl font-bold ${accuracyColor(
                  data.overall.accuracy
                )}`}
              >
                {data.overall.accuracy}%
              </div>
              <div className="text-xs text-gray-600 mt-1">
                {data.overall.total_questions > 0
                  ? `${Math.round(
                      (data.overall.accuracy / 100) *
                        data.overall.total_questions
                    )} / ${data.overall.total_questions} correct`
                  : "—"}
              </div>
            </div>
          </div>

          {/* ── Weakest skills (by_type) ────────────────────────────────── */}
          {data.by_type.length > 0 && (
            <div className="card p-4">
              <h2 className="text-sm font-semibold mb-3 text-gray-200">
                Weakest skills
                <span className="pill bg-white/5 text-gray-400 ml-2">
                  worst first
                </span>
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-line text-gray-500">
                      <th className="pb-2 pr-4 font-medium">Skill / Type</th>
                      <th className="pb-2 pr-4 font-medium">Subsection</th>
                      <th className="pb-2 pr-4 font-medium text-right">
                        Seen
                      </th>
                      <th className="pb-2 pr-4 font-medium text-right">
                        Correct
                      </th>
                      <th className="pb-2 font-medium">Accuracy</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.by_type.map((row) => (
                      <tr
                        key={`${row.subsection_id}||${row.type_tag}`}
                        className="border-b border-line/50 last:border-0 hover:bg-white/[0.02]"
                      >
                        <td className="py-2 pr-4 text-gray-200 font-medium">
                          {row.type_tag}
                        </td>
                        <td className="py-2 pr-4">
                          <span className="pill bg-white/5 text-gray-400">
                            {row.subsection_id}
                          </span>
                        </td>
                        <td className="py-2 pr-4 text-right text-gray-400">
                          {row.count}
                        </td>
                        <td className="py-2 pr-4 text-right text-gray-400">
                          {row.correct}
                        </td>
                        <td className="py-2 min-w-[140px]">
                          <AccuracyBar pct={row.accuracy} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ── Bottom row: by subsection + by difficulty ─────────────── */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* By subsection */}
            {data.by_subsection.length > 0 && (
              <div className="card p-4">
                <h2 className="text-sm font-semibold mb-3 text-gray-200">
                  By subsection
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-line text-gray-500">
                        <th className="pb-2 pr-3 font-medium">Subsection</th>
                        <th className="pb-2 pr-3 font-medium text-right">
                          Qs
                        </th>
                        <th className="pb-2 font-medium">Accuracy</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.by_subsection.map((row) => (
                        <tr
                          key={row.subsection_id}
                          className="border-b border-line/50 last:border-0 hover:bg-white/[0.02]"
                        >
                          <td className="py-2 pr-3 text-gray-200">
                            {row.subsection_id}
                          </td>
                          <td className="py-2 pr-3 text-right text-gray-400">
                            {row.questions}
                          </td>
                          <td className="py-2 min-w-[120px]">
                            <AccuracyBar pct={row.accuracy} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* By difficulty */}
            <div className="card p-4">
              <h2 className="text-sm font-semibold mb-3 text-gray-200">
                By difficulty
              </h2>
              <div className="flex flex-col gap-3">
                {(["Easy", "Medium", "Hard"] as const).map((tier) => {
                  const t = data.by_tier[tier];
                  return (
                    <div key={tier}>
                      <div className="flex items-center justify-between text-xs text-gray-400 mb-1">
                        <span
                          className={
                            tier === "Easy"
                              ? "text-ok"
                              : tier === "Medium"
                              ? "text-warn"
                              : "text-bad"
                          }
                        >
                          {tier}
                        </span>
                        <span className="text-gray-500">
                          {t.questions > 0
                            ? `${t.correct} / ${t.questions}`
                            : "—"}
                        </span>
                      </div>
                      {t.questions > 0 ? (
                        <AccuracyBar pct={t.accuracy} />
                      ) : (
                        <div className="h-1.5 bg-white/5 rounded-full" />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* ── Recent attempts ─────────────────────────────────────────── */}
          {data.recent.length > 0 && (
            <div className="card p-4">
              <h2 className="text-sm font-semibold mb-3 text-gray-200">
                Recent attempts
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-line text-gray-500">
                      <th className="pb-2 pr-4 font-medium">Bank</th>
                      <th className="pb-2 pr-4 font-medium">Student</th>
                      <th className="pb-2 pr-4 font-medium text-right">
                        Score
                      </th>
                      <th className="pb-2 pr-4 font-medium text-right">%</th>
                      <th className="pb-2 font-medium text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recent.map((r) => (
                      <tr
                        key={r.id}
                        className="border-b border-line/50 last:border-0 hover:bg-white/[0.02]"
                      >
                        <td className="py-2 pr-4 text-gray-200">{r.bank_name}</td>
                        <td className="py-2 pr-4 text-gray-400">{r.student}</td>
                        <td className="py-2 pr-4 text-right text-gray-400">
                          {r.correct}/{r.total}
                        </td>
                        <td className="py-2 pr-4 text-right">
                          <span className={accuracyColor(r.pct)}>{r.pct}%</span>
                        </td>
                        <td className="py-2 text-right text-gray-500">
                          {new Date(r.date).toLocaleDateString(undefined, {
                            month: "short",
                            day: "numeric",
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
