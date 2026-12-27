import { NextResponse } from "next/server";
import { editorSession } from "@/lib/auth";
import { listAttempts } from "@/lib/attempts";
import type { Attempt, PerItem } from "@/lib/attempts";

export const dynamic = "force-dynamic";

interface SubsectionStat {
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

export async function GET() {
  const session = await editorSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const attempts: Attempt[] = await listAttempts(session.org);

  if (attempts.length === 0) {
    return NextResponse.json({
      overall: { total_attempts: 0, total_questions: 0, accuracy: 0 },
      by_subsection: [],
      by_tier: { Easy: { questions: 0, correct: 0, accuracy: 0 }, Medium: { questions: 0, correct: 0, accuracy: 0 }, Hard: { questions: 0, correct: 0, accuracy: 0 } },
      by_type: [],
      recent: [],
    });
  }

  // --- overall ---
  const totalAttempts = attempts.length;
  let totalQuestions = 0;
  let totalCorrect = 0;
  for (const a of attempts) {
    totalQuestions += a.total;
    totalCorrect += a.correct;
  }
  const overallAccuracy =
    totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;

  // --- by_subsection ---
  const subsectionMap = new Map<string, SubsectionStat>();
  for (const a of attempts) {
    for (const item of a.per_item) {
      const s = subsectionMap.get(item.subsection_id) ?? {
        attempts: 0,
        questions: 0,
        correct: 0,
        accuracy: 0,
      };
      s.questions += 1;
      if (item.correct) s.correct += 1;
      subsectionMap.set(item.subsection_id, s);
    }
  }
  // count attempts per subsection (an attempt touches a subsection if any per_item has it)
  for (const a of attempts) {
    const seen = new Set<string>();
    for (const item of a.per_item) {
      if (!seen.has(item.subsection_id)) {
        seen.add(item.subsection_id);
        const s = subsectionMap.get(item.subsection_id);
        if (s) s.attempts += 1;
      }
    }
  }
  for (const [, s] of subsectionMap) {
    s.accuracy = s.questions > 0 ? Math.round((s.correct / s.questions) * 100) : 0;
  }
  const bySubsection = Array.from(subsectionMap.entries())
    .map(([subsection_id, stat]) => ({ subsection_id, ...stat }))
    .sort((a, b) => a.accuracy - b.accuracy);

  // --- by_tier ---
  const tierMap: Record<string, TierStat> = {
    Easy: { questions: 0, correct: 0, accuracy: 0 },
    Medium: { questions: 0, correct: 0, accuracy: 0 },
    Hard: { questions: 0, correct: 0, accuracy: 0 },
  };
  for (const a of attempts) {
    for (const item of a.per_item) {
      const t = tierMap[item.tier];
      if (t) {
        t.questions += 1;
        if (item.correct) t.correct += 1;
      }
    }
  }
  for (const t of Object.values(tierMap)) {
    t.accuracy = t.questions > 0 ? Math.round((t.correct / t.questions) * 100) : 0;
  }

  // --- by_type (subsection_id + type_tag composite) ---
  const typeMap = new Map<string, TypeStat>();
  for (const a of attempts) {
    for (const item of a.per_item) {
      const key = `${item.subsection_id}||${item.type_tag}`;
      const s = typeMap.get(key) ?? {
        subsection_id: item.subsection_id,
        type_tag: item.type_tag,
        count: 0,
        correct: 0,
        accuracy: 0,
      };
      s.count += 1;
      if (item.correct) s.correct += 1;
      typeMap.set(key, s);
    }
  }
  for (const [, s] of typeMap) {
    s.accuracy = s.count > 0 ? Math.round((s.correct / s.count) * 100) : 0;
  }
  const byType = Array.from(typeMap.values())
    .sort((a, b) => a.accuracy - b.accuracy || b.count - a.count)
    .slice(0, 15);

  // --- recent: last 10 attempts (already sorted newest-first by listAttempts) ---
  const recent: RecentAttempt[] = attempts.slice(0, 10).map((a) => ({
    id: a.id,
    bank_name: a.bank_name,
    student: a.student ?? "—",
    correct: a.correct,
    total: a.total,
    pct: a.total > 0 ? Math.round((a.correct / a.total) * 100) : 0,
    date: a.created_at,
  }));

  return NextResponse.json({
    overall: {
      total_attempts: totalAttempts,
      total_questions: totalQuestions,
      accuracy: overallAccuracy,
    },
    by_subsection: bySubsection,
    by_tier: tierMap,
    by_type: byType,
    recent,
  });
}
