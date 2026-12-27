import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { readQuizToken } from "@/lib/quiz-access";
import { validId } from "@/lib/item-validation";
import { editorSession } from "@/lib/auth";
import { getBank } from "@/lib/store";
import { answerMatches, recordAttempt, listAttempts } from "@/lib/attempts";
import type { PerItem } from "@/lib/attempts";

// ---------------------------------------------------------------------------
// POST /api/attempts
// Body: { bank_id, bank_name, student?, answers: Record<itemId, string> }
// ---------------------------------------------------------------------------
export async function POST(req: NextRequest) {
  let body: {
    bank_id: string;
    bank_name: string;
    student?: string;
    answers: Record<string, string>;
    token?: string;
    revision?: string;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  if(!body || typeof body!=="object") return NextResponse.json({error:"Invalid submission"}, {status:400});
  const { bank_id, student, answers } = body;
  const grant = body.token ? await readQuizToken(body.token) : null;
  const session = body.token ? null : await editorSession();
  if (!grant && !session || grant && grant.bank !== bank_id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const org = grant?.org ?? session!.org;

  if (!validId(bank_id) || !answers || typeof answers !== "object" || Array.isArray(answers) || Object.keys(answers).length > 200 || Object.values(answers).some((v) => typeof v !== "string" || v.length > 1000) || student != null && (typeof student !== "string" || student.length > 200)) {
    return NextResponse.json({ error: "missing bank_id or answers" }, { status: 400 });
  }

  try {
  const bank = await getBank(org, bank_id);
  if (!bank || grant && grant.revision !== bank.created_at) return NextResponse.json({ error: "bank not found" }, { status: 404 });

  if (body.revision && body.revision !== bank.created_at) return NextResponse.json({error:"This set has changed. Open the latest quiz."},{status:409});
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
      subsection_id: item.subsection_id ?? bank.subsection_id,
      tier: item.tier,
      correct,
    };
  });

  const total = per_item.length;
  const correct = per_item.filter((p) => p.correct).length;

  const attempt = {
    id: randomUUID(),
    org,
    bank_id,
    bank_name: bank.name,
    student: student ?? undefined,
    total,
    correct,
    per_item,
    created_at: new Date().toISOString(),
  };

  await recordAttempt(attempt);

  return NextResponse.json({ total, correct, per_item, review: bank.items.map((item) => ({ item_id: item.item_id, key: item.key, rationale: item.rationale })) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e: any) {
    return NextResponse.json({ error: "Your answers couldn’t be saved. Please retry." }, { status: 500 });
  }
}

// ---------------------------------------------------------------------------
// GET /api/attempts
// Returns all attempts for the session's org.
// ---------------------------------------------------------------------------
export async function GET() {
  const s = await editorSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const attempts = await listAttempts(s.org);
  return NextResponse.json({ attempts });
}
