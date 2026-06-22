import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { loadSpecPack, type Item } from "@/lib/specpack";
import { assemblePrompt, type GenParams } from "@/lib/prompt";
import { generateJSON, extractJSONArray, hasKey } from "@/lib/anthropic";
import { verifyBatch } from "@/lib/verify";
import { addUsage, getUsage, recordRun, getRecentTopics, addRecentTopics } from "@/lib/store";

export const maxDuration = 60;

// Per-request chunk cap. The client loops to reach larger totals. Keeps each
// serverless invocation short enough to finish before the platform timeout.
const CHUNK_CAP = 3;

function jsonLine(obj: unknown) {
  return new TextEncoder().encode("\n" + JSON.stringify(obj) + "\n");
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { subsection_id?: string; avoid_topics?: string[] } & GenParams;
  const { subsection_id } = body;
  if (!subsection_id) return Response.json({ error: "subsection_id required" }, { status: 400 });

  const sp = loadSpecPack(subsection_id);
  if (!sp) return Response.json({ error: `unknown subsection '${subsection_id}'` }, { status: 404 });
  if (!hasKey()) return Response.json({ error: "Server missing OPENROUTER_API_KEY — set it in Netlify env." }, { status: 503 });

  const n = Math.max(1, Math.min(CHUNK_CAP, body.count ?? 5));
  const used = await getUsage(session.org).catch(() => 0);
  if (used + n > session.limit) {
    return Response.json({ error: `monthly limit reached (${used}/${session.limit})` }, { status: 429 });
  }

  const isRW = sp.meta.test === "Reading and Writing";
  // Topic memory only matters for R&W passages. Merge subjects already produced in this
  // session (sent by the client across chunks) with subjects persisted from recent runs,
  // so passages don't repeat within a batch OR echo earlier generations.
  const recentTopics = isRW ? await getRecentTopics(session.org, subsection_id).catch(() => []) : [];
  const avoidTopics = isRW
    ? Array.from(new Set([...(body.avoid_topics ?? []), ...recentTopics].map((t) => `${t}`.trim()).filter(Boolean)))
    : undefined;

  const params: GenParams = {
    count: n,
    mc_pct: body.mc_pct,
    difficulty_mix: body.difficulty_mix,
    type_weights: body.type_weights,
    include_rationale: body.include_rationale ?? true,
    avoid_topics: avoidTopics,
    diversity_seed: body.diversity_seed ?? Math.floor(Math.random() * 1e9),
  };

  // Stream keepalive whitespace while we work, then the final JSON line. This
  // prevents the platform's idle-connection timeout from killing a slow LLM call.
  const stream = new ReadableStream({
    async start(controller) {
      const ka = setInterval(() => {
        try { controller.enqueue(new TextEncoder().encode(" ")); } catch { /* closed */ }
      }, 3000);
      try {
        const { system, user } = assemblePrompt(sp, params);
        const raw = await generateJSON(system, user, Math.min(16000, 1400 * n));
        let items = (extractJSONArray(raw) as Item[]).map((it, i) => ({
          ...it,
          item_id: it.item_id || `${sp.meta.item_code_prefix ?? "ITEM"}-${String(i + 1).padStart(3, "0")}`,
        }));
        items = await verifyBatch(items, sp);

        const passed = items.filter((it) => it.qa?.verify_pass !== false).length;
        if (isRW) {
          const fresh = items.map((it) => it.topic).filter((t): t is string => !!t && t.trim().length > 0);
          await addRecentTopics(session.org, subsection_id, fresh).catch(() => {});
        }
        await addUsage(session.org, items.length).catch(() => {});
        await recordRun({
          id: `${Date.now()}-${Math.round(Math.random() * 1e6)}`,
          org: session.org, subsection_id, count: items.length, passed,
          created_at: new Date().toISOString(), created_by: session.user,
        }).catch(() => {});

        controller.enqueue(jsonLine({ ok: true, subsection: sp.meta.subsection, items, passed, total: items.length }));
      } catch (e: any) {
        controller.enqueue(jsonLine({ ok: false, error: e?.message || "generation failed" }));
      } finally {
        clearInterval(ka);
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
