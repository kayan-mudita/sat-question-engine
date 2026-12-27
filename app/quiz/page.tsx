"use client";

import { Suspense, useEffect, useState, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { RichText } from "@/components/RichText";
import { Figure } from "@/lib/figures/index";
import { ToastHost, toast } from "@/components/Toast";
import type { Item } from "@/lib/specpack";
import type { PerItem } from "@/lib/attempts";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface Bank {
  id: string;
  name: string;
  subsection_id: string;
  items: Item[];
}

interface GradeResult {
  total: number;
  correct: number;
  per_item: PerItem[];
}

// ---------------------------------------------------------------------------
// Tier pill helper
// ---------------------------------------------------------------------------

function TierPill({ tier }: { tier: string }) {
  const cls =
    tier === "Easy"
      ? "bg-ok/15 text-ok"
      : tier === "Medium"
      ? "bg-warn/15 text-warn"
      : "bg-bad/15 text-bad";
  return <span className={`pill ${cls}`}>{tier}</span>;
}

// ---------------------------------------------------------------------------
// Progress bar
// ---------------------------------------------------------------------------

function ProgressBar({ current, total }: { current: number; total: number }) {
  const pct = total > 0 ? Math.round((current / total) * 100) : 0;
  return (
    <div className="w-full bg-line rounded-full h-1.5 overflow-hidden">
      <div
        className="h-full bg-accent transition-all duration-300"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Option letters
// ---------------------------------------------------------------------------

const OPTION_KEYS = ["A", "B", "C", "D"] as const;
type OptionKey = (typeof OPTION_KEYS)[number];

// ---------------------------------------------------------------------------
// Single question card
// ---------------------------------------------------------------------------

function QuestionCard({
  item,
  index,
  total,
  answer,
  onAnswer,
}: {
  item: Item;
  index: number;
  total: number;
  answer: string;
  onAnswer: (v: string) => void;
}) {
  return (
    <div className="card p-6 space-y-5">
      {/* Header row */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <span className="text-sm text-gray-400 font-medium">
          Q{index + 1} of {total}
        </span>
        <div className="flex items-center gap-2">
          <TierPill tier={item.tier} />
          <span className="pill bg-white/5 text-gray-300">{item.format}</span>
        </div>
      </div>

      {/* Passage */}
      {item.passage && (
        <div className="text-sm text-gray-200 leading-relaxed border-l-2 border-accent/40 pl-4 italic">
          <RichText>{item.passage}</RichText>
          {item.attribution && <div className="mt-2 text-xs not-italic text-gray-500">{item.attribution}</div>}
        </div>
      )}

      {/* Main figure */}
      {item.figure && (
        <div className="flex justify-center">
          <Figure spec={item.figure} />
        </div>
      )}

      {/* Stem */}
      <div className="text-base text-gray-100 leading-relaxed font-medium">
        <RichText>{item.stem}</RichText>
      </div>

      {/* MC options */}
      {item.format === "MC" && item.options && (
        <fieldset className="space-y-2">
          <legend className="sr-only">Answer choices</legend>
          {OPTION_KEYS.map((letter) => {
            const text = item.options?.[letter];
            if (!text) return null;
            const fig = item.optionFigures?.[letter];
            const chosen = answer === letter;
            return (
              <label
                key={letter}
                className={[
                  "flex items-start gap-3 rounded-lg border px-4 py-3 cursor-pointer transition-colors",
                  chosen
                    ? "border-accent bg-accent/10 text-white"
                    : "border-line hover:border-accent/50 hover:bg-white/5 text-gray-300",
                ].join(" ")}
              >
                <input
                  type="radio"
                  name={`q-${item.item_id}`}
                  value={letter}
                  checked={chosen}
                  onChange={() => onAnswer(letter)}
                  className="sr-only"
                />
                <span
                  className={[
                    "shrink-0 mt-0.5 w-6 h-6 rounded-full border flex items-center justify-center text-xs font-bold",
                    chosen
                      ? "border-accent bg-accent text-white"
                      : "border-line text-gray-400",
                  ].join(" ")}
                  aria-hidden="true"
                >
                  {letter}
                </span>
                <span className="flex-1 text-sm leading-relaxed">
                  <RichText>{text}</RichText>
                  {fig && (
                    <div className="mt-2 flex justify-start">
                      <Figure spec={fig} />
                    </div>
                  )}
                </span>
              </label>
            );
          })}
        </fieldset>
      )}

      {/* SPR input */}
      {item.format === "SPR" && (
        <div className="space-y-1">
          <label htmlFor={`spr-${item.item_id}`} className="label">
            Enter your answer
          </label>
          <input
            id={`spr-${item.item_id}`}
            type="text"
            className="input max-w-xs"
            placeholder="e.g. 3/4 or 0.75"
            value={answer}
            onChange={(e) => onAnswer(e.target.value)}
            autoComplete="off"
          />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Results view
// ---------------------------------------------------------------------------

function ResultsView({
  items,
  answers,
  gradeResult,
  bank,
  onRetake,
}: {
  items: Item[];
  answers: Record<string, string>;
  gradeResult: GradeResult;
  bank: Bank;
  onRetake: () => void;
}) {
  const pct = gradeResult.total > 0
    ? Math.round((gradeResult.correct / gradeResult.total) * 100)
    : 0;

  const scoreColor =
    pct >= 80 ? "text-ok" : pct >= 50 ? "text-warn" : "text-bad";

  // Build a lookup from item_id → PerItem for O(1) access
  const resultMap = new Map<string, PerItem>(
    gradeResult.per_item.map((p) => [p.item_id, p])
  );

  return (
    <div className="space-y-6">
      {/* Score card */}
      <div className="card p-8 text-center space-y-3">
        <h2 className="text-xl font-semibold text-gray-100">Results</h2>
        <div className={`text-6xl font-bold tabular-nums ${scoreColor}`}>
          {pct}%
        </div>
        <p className="text-gray-400 text-sm">
          {gradeResult.correct} correct out of {gradeResult.total}
        </p>
        <div className="flex justify-center gap-4 pt-2 flex-wrap">
          <div className="text-center">
            <div className="text-2xl font-bold text-ok">{gradeResult.correct}</div>
            <div className="text-xs text-gray-400">Correct</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-bad">
              {gradeResult.total - gradeResult.correct}
            </div>
            <div className="text-xs text-gray-400">Incorrect</div>
          </div>
        </div>
      </div>

      {/* Per-question review */}
      <div className="space-y-4">
        <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider">
          Question Review
        </h3>
        {items.map((item, idx) => {
          const result = resultMap.get(item.item_id);
          const isCorrect = result?.correct ?? false;
          const given = answers[item.item_id] ?? "";
          const correctKey = item.key;

          return (
            <div
              key={item.item_id}
              className={[
                "card p-5 space-y-4 border-l-4",
                isCorrect ? "border-ok" : "border-bad",
              ].join(" ")}
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <span className="text-sm text-gray-400 font-medium">
                  Q{idx + 1}
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                  <TierPill tier={item.tier} />
                  <span
                    className={[
                      "pill font-semibold",
                      isCorrect
                        ? "bg-ok/15 text-ok"
                        : "bg-bad/15 text-bad",
                    ].join(" ")}
                  >
                    {isCorrect ? "✓ Correct" : "✕ Incorrect"}
                  </span>
                </div>
              </div>

              {/* Passage snippet */}
              {item.passage && (
                <div className="text-xs text-gray-500 leading-relaxed border-l-2 border-line pl-3 italic">
                  <RichText>{item.passage}</RichText>
                  {item.attribution && <div className="mt-1 not-italic text-gray-600">{item.attribution}</div>}
                </div>
              )}

              {/* Figure */}
              {item.figure && (
                <div className="flex justify-start">
                  <Figure spec={item.figure} />
                </div>
              )}

              {/* Stem */}
              <div className="text-sm text-gray-200 leading-relaxed">
                <RichText>{item.stem}</RichText>
              </div>

              {/* Answer comparison */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Student's answer */}
                <div
                  className={[
                    "rounded-lg border px-4 py-3 space-y-1",
                    isCorrect
                      ? "border-ok/40 bg-ok/5"
                      : "border-bad/40 bg-bad/5",
                  ].join(" ")}
                >
                  <div className="text-xs text-gray-500 font-medium uppercase tracking-wider">
                    Your answer
                  </div>
                  <div
                    className={[
                      "text-sm font-semibold",
                      isCorrect ? "text-ok" : "text-bad",
                    ].join(" ")}
                  >
                    {given
                      ? item.format === "MC"
                        ? `${given} — ${item.options?.[given as OptionKey] ?? given}`
                        : given
                      : <span className="text-gray-500 italic">No answer</span>}
                  </div>
                </div>

                {/* Correct answer */}
                <div className="rounded-lg border border-ok/40 bg-ok/5 px-4 py-3 space-y-1">
                  <div className="text-xs text-gray-500 font-medium uppercase tracking-wider">
                    Correct answer
                  </div>
                  <div className="text-sm font-semibold text-ok">
                    {item.format === "MC"
                      ? `${correctKey} — ${item.options?.[correctKey as OptionKey] ?? correctKey}`
                      : correctKey}
                  </div>
                </div>
              </div>

              {/* Rationale */}
              {item.rationale && (
                <div className="bg-white/3 border border-line rounded-lg px-4 py-3 space-y-1">
                  <div className="text-xs text-gray-500 font-medium uppercase tracking-wider">
                    Explanation
                  </div>
                  <div className="text-sm text-gray-300 leading-relaxed">
                    <RichText>{item.rationale}</RichText>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Actions */}
      <div className="flex gap-3 flex-wrap pb-8">
        <button onClick={onRetake} className="btn-primary">
          Retake Quiz
        </button>
        <Link href="/library" className="btn-ghost">
          Back to Library
        </Link>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Loading / error states
// ---------------------------------------------------------------------------

function CenteredMessage({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <div className="text-center space-y-3 max-w-sm">{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Quiz Page
// ---------------------------------------------------------------------------

export default function QuizPageWrapper() {
  return (
    <Suspense fallback={<div className="card p-10 text-center text-gray-400">Loading quiz…</div>}>
      <QuizPage />
    </Suspense>
  );
}

function QuizPage() {
  const params = useSearchParams();
  const bankId = params.get("bank");
  const token = params.get("token");

  // Bank loading
  const [bank, setBank] = useState<Bank | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Quiz state
  const [student, setStudent] = useState("");
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  // Results
  const [gradeResult, setGradeResult] = useState<GradeResult | null>(null);

  // ---------------------------------------------------------------------------
  // Load bank
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (!bankId) {
      setLoadError("No bank selected. Add ?bank=<id> to the URL.");
      return;
    }
    let cancelled = false;
    fetch(`/api/quiz?bank=${encodeURIComponent(bankId)}${token ? `&token=${encodeURIComponent(token)}` : ""}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data.bank) {
          setBank(data.bank);
        } else {
          setLoadError(data.error ?? "Bank not found.");
        }
      })
      .catch(() => {
        if (!cancelled) setLoadError("Failed to load bank.");
      });
    return () => { cancelled = true; };
  }, [bankId, token]);

  // ---------------------------------------------------------------------------
  // Handlers
  // ---------------------------------------------------------------------------

  const setAnswer = useCallback((itemId: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [itemId]: value }));
  }, []);

  const handleSubmit = useCallback(
    async (force = false) => {
      if (!bank) return;
      const items = bank.items;
      const unanswered = items.filter((it) => !answers[it.item_id]?.trim()).length;

      if (unanswered > 0 && !force) {
        const ok = window.confirm(
          `You have ${unanswered} unanswered question${unanswered === 1 ? "" : "s"}. Submit anyway?`
        );
        if (!ok) return;
      }

      setSubmitting(true);
      try {
        const res = await fetch("/api/attempts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            bank_id: bank.id,
            bank_name: bank.name,
            student: student.trim() || undefined,
            answers, token,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          toast(data.error ?? "Submission failed", "err");
          return;
        }
        const review = new Map<string, { key: string; rationale?: string }>((data.review ?? []).map((r: { item_id: string; key: string; rationale?: string }) => [r.item_id, r]));
        setBank({ ...bank, items: bank.items.map((item) => ({ ...item, ...review.get(item.item_id) })) });
        setGradeResult(data as GradeResult);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch {
        toast("Network error — please try again.", "err");
      } finally {
        setSubmitting(false);
      }
    },
    [bank, answers, student, token]
  );

  const handleRetake = useCallback(() => {
    setAnswers({});
    setCurrentIdx(0);
    setGradeResult(null);
    setBank((b) => b ? { ...b, items: b.items.map(({ key: _key, rationale: _rationale, ...item }) => ({ ...item, key: "" })) } : b);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  // ---------------------------------------------------------------------------
  // Render: loading / error
  // ---------------------------------------------------------------------------

  if (!bankId) {
    return (
      <>
        <ToastHost />
        <CenteredMessage>
          <p className="text-bad text-sm">No bank selected.</p>
          <Link href="/library" className="btn-ghost text-sm">
            Go to Library
          </Link>
        </CenteredMessage>
      </>
    );
  }

  if (loadError) {
    return (
      <>
        <ToastHost />
        <CenteredMessage>
          <p className="text-bad text-sm">{loadError}</p>
          <Link href="/library" className="btn-ghost text-sm">
            Go to Library
          </Link>
        </CenteredMessage>
      </>
    );
  }

  if (!bank) {
    return (
      <>
        <ToastHost />
        <CenteredMessage>
          <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-gray-400 text-sm">Loading quiz…</p>
        </CenteredMessage>
      </>
    );
  }

  const items = bank.items;

  if (items.length === 0) {
    return (
      <>
        <ToastHost />
        <CenteredMessage>
          <p className="text-gray-400 text-sm">This bank has no questions.</p>
          <Link href="/library" className="btn-ghost text-sm">
            Back to Library
          </Link>
        </CenteredMessage>
      </>
    );
  }

  const currentItem = items[currentIdx];
  const answeredCount = items.filter((it) => answers[it.item_id]?.trim()).length;
  const allAnswered = answeredCount === items.length;

  // ---------------------------------------------------------------------------
  // Render: results
  // ---------------------------------------------------------------------------

  if (gradeResult) {
    return (
      <>
        <ToastHost />
        <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-semibold text-gray-100 flex-1 truncate">
              {bank.name}
            </h1>
            {student && (
              <span className="pill bg-accent/15 text-accent">{student}</span>
            )}
          </div>
          <ResultsView
            items={items}
            answers={answers}
            gradeResult={gradeResult}
            bank={bank}
            onRetake={handleRetake}
          />
        </div>
      </>
    );
  }

  // ---------------------------------------------------------------------------
  // Render: quiz
  // ---------------------------------------------------------------------------

  return (
    <>
      <ToastHost />
      <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">

        {/* Bank header */}
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Link href="/library" className="text-xs text-gray-500 hover:text-gray-300 transition-colors">
              Library
            </Link>
            <span className="text-gray-600 text-xs">/</span>
            <h1 className="text-base font-semibold text-gray-100 truncate">
              {bank.name}
            </h1>
          </div>
        </div>

        {/* Student name (optional) */}
        <div className="card p-4 space-y-2">
          <label htmlFor="student-name" className="label">
            Student name <span className="text-gray-600">(optional)</span>
          </label>
          <input
            id="student-name"
            type="text"
            className="input max-w-xs"
            placeholder="e.g. Alex Smith"
            value={student}
            onChange={(e) => setStudent(e.target.value)}
          />
        </div>

        {/* Progress header */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span>Q{currentIdx + 1} of {items.length}</span>
            <span>{answeredCount}/{items.length} answered</span>
          </div>
          <ProgressBar current={answeredCount} total={items.length} />
        </div>

        {/* Question card */}
        <QuestionCard
          item={currentItem}
          index={currentIdx}
          total={items.length}
          answer={answers[currentItem.item_id] ?? ""}
          onAnswer={(v) => setAnswer(currentItem.item_id, v)}
        />

        {/* Navigation */}
        <div className="flex items-center gap-3">
          <button
            className="btn-ghost"
            disabled={currentIdx === 0}
            onClick={() => setCurrentIdx((i) => i - 1)}
          >
            ← Prev
          </button>
          <div className="flex-1 flex justify-center gap-1 flex-wrap">
            {items.map((it, i) => {
              const done = !!answers[it.item_id]?.trim();
              const active = i === currentIdx;
              return (
                <button
                  key={it.item_id}
                  onClick={() => setCurrentIdx(i)}
                  title={`Q${i + 1}`}
                  aria-label={`Go to question ${i + 1}`}
                  aria-current={active ? "true" : undefined}
                  className={[
                    "w-7 h-7 rounded-md text-xs font-medium transition-colors",
                    active
                      ? "bg-accent text-white"
                      : done
                      ? "bg-ok/20 text-ok border border-ok/40"
                      : "bg-line text-gray-400 hover:bg-white/10",
                  ].join(" ")}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
          <button
            className="btn-ghost"
            disabled={currentIdx === items.length - 1}
            onClick={() => setCurrentIdx((i) => i + 1)}
          >
            Next →
          </button>
        </div>

        {/* Submit */}
        <div className="flex flex-col items-stretch gap-3 pt-2 pb-8">
          <button
            className="btn-primary w-full"
            disabled={submitting}
            onClick={() => handleSubmit(allAnswered)}
          >
            {submitting
              ? "Submitting…"
              : allAnswered
              ? "Submit Quiz"
              : `Submit (${items.length - answeredCount} unanswered)`}
          </button>
          {!allAnswered && (
            <p className="text-xs text-gray-500 text-center">
              You can submit with unanswered questions — you'll be asked to confirm.
            </p>
          )}
        </div>
      </div>
    </>
  );
}
