import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { loadSpecPack, type Item } from "@/lib/specpack";
import { assemblePrompt, type GenParams } from "@/lib/prompt";
import { generateJSON, extractJSONArray } from "@/lib/anthropic";
import { verifyBatch } from "@/lib/verify";
import { addUsage, getUsage, recordRun } from "@/lib/store";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { subsection_id?: string } & GenParams;
  const { subsection_id, count = 10 } = body;
  if (!subsection_id) return NextResponse.json({ error: "subsection_id required" }, { status: 400 });

  const sp = loadSpecPack(subsection_id);
  if (!sp) return NextResponse.json({ error: `unknown subsection '${subsection_id}'` }, { status: 404 });

  const n = Math.max(1, Math.min(50, count));
  const used = await getUsage(session.org).catch(() => 0);
  if (used + n > session.limit) {
    return NextResponse.json({ error: `monthly limit reached (${used}/${session.limit})` }, { status: 429 });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "Server missing ANTHROPIC_API_KEY — set it in Netlify env." }, { status: 503 });
  }

  const params: GenParams = {
    count: n,
    mc_pct: body.mc_pct,
    difficulty_mix: body.difficulty_mix,
    type_weights: body.type_weights,
    include_rationale: body.include_rationale ?? true,
  };

  try {
    const { system, user } = assemblePrompt(sp, params);
    const raw = await generateJSON(system, user, Math.min(20000, 1200 * n));
    let items = (extractJSONArray(raw) as Item[]).map((it, i) => ({
      ...it,
      item_id: it.item_id || `${sp.meta.item_code_prefix ?? "ITEM"}-${String(i + 1).padStart(3, "0")}`,
    }));

    items = await verifyBatch(items, sp);

    // one repair pass on failed items
    const failed = items.filter((it) => it.qa?.verify_pass === false);
    if (failed.length) {
      const repairUser =
        `These ${failed.length} items failed verification. Regenerate ONLY these, fixing the listed problems. ` +
        `Return a JSON array of replacements with the SAME item_ids.\n\n` +
        failed.map((f) => `${f.item_id} (${f.type_tag}/${f.tier}): ${(f.qa?.verify_notes ?? []).join("; ")}`).join("\n") +
        `\n\nOriginal items:\n${JSON.stringify(failed)}`;
      try {
        const rawFix = await generateJSON(system, repairUser, Math.min(16000, 1200 * failed.length));
        const fixes = await verifyBatch(extractJSONArray(rawFix) as Item[], sp);
        const byId = new Map(fixes.map((f) => [f.item_id, f]));
        items = items.map((it) => byId.get(it.item_id) ?? it);
      } catch { /* keep originals with flags */ }
    }

    const passed = items.filter((it) => it.qa?.verify_pass !== false).length;
    await addUsage(session.org, n).catch(() => {});
    await recordRun({
      id: `${Date.now()}-${Math.round(passed)}`,
      org: session.org, subsection_id, count: n, passed,
      created_at: new Date().toISOString(), created_by: session.user,
    }).catch(() => {});

    return NextResponse.json({ subsection: sp.meta.subsection, items, passed, total: items.length });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "generation failed" }, { status: 500 });
  }
}
