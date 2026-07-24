// Vetted item bank admin. GET: stock levels per subsection. POST (owner): fill the pool
// for a subsection — generate + verify server-side, deposit only passing items.
import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { listSpecPacks, loadSpecPack, type Item } from "@/lib/specpack";
import { assemblePrompt } from "@/lib/prompt";
import { generateJSON, extractJSONArray, hasKey } from "@/lib/anthropic";
import { verifyBatch, sanitizeItem } from "@/lib/verify";
import { randomizeAnswerKey } from "@/lib/answer-balance";
import { bankLevels, deposit } from "@/lib/itembank";

export const maxDuration = 60;

export async function GET() {
  const session = await getSession();
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });
  const subs = listSpecPacks().map((s) => s.id);
  const levels = await bankLevels(subs);
  return Response.json({ ok: true, levels });
}

// One fill call = one LLM call (stays under the serverless execution limit). The client
// (or a cron) loops to reach a target stock level.
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (session.role !== "owner") return Response.json({ error: "owner only" }, { status: 403 });
  if (!hasKey()) return Response.json({ error: "missing OPENROUTER_API_KEY" }, { status: 503 });

  const body = (await req.json().catch(() => ({}))) as { subsection_id?: string; count?: number };
  const sp = body.subsection_id ? loadSpecPack(body.subsection_id) : null;
  if (!sp) return Response.json({ error: "unknown subsection" }, { status: 404 });

  const n = Math.max(1, Math.min(3, body.count ?? 2));
  const { system, user } = assemblePrompt(sp, {
    count: n,
    include_rationale: true,
    diversity_seed: Math.floor(Math.random() * 1e9),
  });
  const raw = await generateJSON(system, user, Math.min(16000, 1400 * n));
  let batch = (extractJSONArray(raw) as Item[]).map(randomizeAnswerKey).map(sanitizeItem);
  batch = await verifyBatch(batch, sp);
  const passing = batch.filter((it) => it.qa?.verify_pass !== false);
  const deposited = await deposit(sp.meta.id, passing);
  return Response.json({ ok: true, generated: batch.length, deposited });
}
