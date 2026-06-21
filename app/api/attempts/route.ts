import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getBank } from "@/lib/store";
import { answerMatches, recordAttempt, listAttempts } from "@/lib/attempts";
import type { PerItem } from "@/lib/attempts";

// ---------------------------------------------------------------------------
// POST /api/attempts
// Body: { bank_id, bank_name, student?, answers: Record<itemId, string> }
// ---------------------------------------------------------------------------
export async function POST(req: NextRequest) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: {
    bank_id: string;
    bank_name: string;
    student?: string;
    answers: Record<string, string>;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const { bank_id, bank_name, student, answers } = body;

  if (!bank_id || typeof answers !== "object") {
    return NextResponse.json({ error: "missing bank_id or answers" }, { status: 400 });
  }

  try {
  const bank = await getBank(s.org, bank_id);
  if (!bank) return NextResponse.json({ error: "bank not found" }, { status: 404 });

  const per_item: PerItem[] = bank.items.map((item) => {
    const given = answers[item.item_id] ?? "";
    const correct = answerMatches(
      item.format,
      item.key,
      item.spr_accepted_forms,
      given
    );
    return {
      item_id: item.item_id,
      type_tag: item.type_tag,
      subsection_id: bank.subsection_id,
      tier: item.tier,
      correct,
    };
  });

  const total = per_item.length;
  const correct = per_item.filter((p) => p.correct).length;

  const attempt = {
    id: `${Date.now()}`,
    org: s.org,
    bank_id,
    bank_name: bank_name ?? bank.name,
    student: student ?? undefined,
    total,
    correct,
    per_item,
    created_at: new Date().toISOString(),
  };

  await recordAttempt(attempt);

  return NextResponse.json({ total, correct, per_item });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "attempt failed" }, { status: 500 });
  }
}

// ---------------------------------------------------------------------------
// GET /api/attempts
// Returns all attempts for the session's org.
// ---------------------------------------------------------------------------
export async function GET() {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const attempts = await listAttempts(s.org);
  return NextResponse.json({ attempts });
}
