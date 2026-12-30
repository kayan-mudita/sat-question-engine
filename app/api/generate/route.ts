import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { editorSession } from "@/lib/auth";
import { loadSpecPack, type Item } from "@/lib/specpack";
import type { GenParams } from "@/lib/prompt";
import { getTally, planItems, recordTally, type Tally } from "@/lib/item-plan";
import { hasKey } from "@/lib/anthropic";
import { generateItems, parseParams } from "@/lib/generation";
import { supportsSourcePassages } from "@/lib/rw-source";
import { pickPassages, pickPairs, needsPairs } from "@/lib/corpus";
import { recordRun, getRecentTopics, addRecentTopics } from "@/lib/store";
import { withdraw } from "@/lib/itembank";
import { claimUnseen, getSeen, itemFingerprint } from "@/lib/seen-items";
import { metered, requestHash, RequestError } from "@/lib/quota";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const session = await editorSession();
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const error = parseParams(body);
  if (error) return Response.json({ error }, { status: 400 });
  const sp = loadSpecPack(body.subsection_id);
  if (!sp) return Response.json({ error: "Unknown subsection" }, { status: 404 });
  if (!hasKey()) return Response.json({ error: "Generation is not configured" }, { status: 503 });
  const cap = Math.max(1, Math.min(3, Math.floor(Number(process.env.SAT_CHUNK_CAP) || 1)));
  const n = Math.min(cap, body.count ?? 1);
  const id = req.headers.get("idempotency-key") ?? randomUUID();
  const abort = new AbortController();
  const signal = AbortSignal.any([req.signal, abort.signal]);
  const encoder = new TextEncoder();
  let closed = false;
  const stream = new ReadableStream({
    async start(controller) {
      const keepalive = setInterval(() => { if (!closed) controller.enqueue(encoder.encode(" ")); }, 3000);
      try {
        const result = await metered(session, id, requestHash({ kind: "batch", body }), n, async () => {
          const isRW = sp.meta.test === "Reading and Writing";
          const warnings: string[] = [];
          let recent: string[] = [];
          if (isRW) {
            try { recent = await getRecentTopics(session.org, sp.meta.id); }
            catch { console.error("Topic history unavailable"); warnings.push("Topic history unavailable"); }
          }
          const params: GenParams = { ...body, count: n, avoid_topics: [...new Set<string>([...(body.avoid_topics ?? []), ...recent])] };
          const useSource = body.source === "public-domain" && supportsSourcePassages(sp.meta.id);
          if (useSource) {
            params.source_passages = needsPairs(sp.meta.id)
              ? pickPairs(n, params.avoid_topics).map(([a, b]) => ({ text1: a.text, text2: b.text, attribution: `Text 1 ${a.attribution} Text 2 ${b.attribution}` }))
              : pickPassages(n, params.avoid_topics).map((p) => ({ text: p.text, attribution: p.attribution }));
            if (params.source_passages.length < n) warnings.push("Not enough distinct source passages available");
          }
          let tally: Tally = {};
          try { tally = await getTally(session.org, sp.meta.id); }
          catch { console.error("Question mix history unavailable"); }
          const plan = planItems(sp, n, { mix: params.difficulty_mix, mc_pct: params.mc_pct, constraints: params.constraints, type_weights: params.type_weights, tally });
          let items: Item[] = [];
          let seen = new Set<string>();
          try { seen = await getSeen(session.org, sp.meta.id); }
          catch { console.error("Question history unavailable"); warnings.push("Question history unavailable; repeats are possible"); }
          for (let i = 0; i < plan.length; i++) {
            signal.throwIfAborted();
            const slot = plan[i];
            const constraints = { ...params.constraints, tiers: [slot.tier], formats: [slot.format], type_tags: [slot.type] };
            const eligible = !useSource && !constraints.figure && !constraints.keyword?.trim();
            let batch: Item[] = [];
            if (eligible) {
              try { batch = await withdraw(sp.meta.id, 1, constraints, (item) => !seen.has(itemFingerprint(item))); }
              catch { console.error("Item pool unavailable"); warnings.push("Item pool unavailable; generated live"); }
            }
            if (!batch.length) batch = await generateItems(sp, { ...params, count: 1, plan: [slot], constraints,
              source_passages: params.source_passages?.[i] ? [params.source_passages[i]] : undefined }, signal);
            items.push(...batch.map((item) => ({ ...item, subsection_id: sp.meta.id,
              attribution: item.attribution || params.source_passages?.[i]?.attribution,
              rationale: params.include_rationale === false ? undefined : item.rationale })));
          }
          // A repeat is dropped and reported as a shortfall, which the set builder already retries.
          try { items = await claimUnseen(session.org, sp.meta.id, items); }
          catch { console.error("Question history write failed", { id }); warnings.push("Question history could not be saved"); }
          try { await recordTally(session.org, sp.meta.id, items); }
          catch { console.error("Question mix history write failed", { id }); }
          const passed = items.filter((item) => item.qa?.verification === "confirmed").length;
          try {
            await recordRun({ id, org: session.org, subsection_id: sp.meta.id, count: items.length, passed, created_at: new Date().toISOString(), created_by: session.user });
          } catch { console.error("Run history write failed", { id }); warnings.push("Run history could not be saved"); }
          if (isRW) {
            try { await addRecentTopics(session.org, sp.meta.id, items.map((item) => item.topic ?? "")); }
            catch { console.error("Topic history write failed"); warnings.push("Topic history could not be saved"); }
          }
          return { ok: true, subsection: sp.meta.subsection, items, passed, total: items.length, requested: n,
            shortfall: items.length < n, review_required: items.length - passed, warnings };
        });
        if (!closed) controller.enqueue(encoder.encode(`\n${JSON.stringify(result)}\n`));
      } catch (e) {
        const status = e instanceof RequestError ? e.status : 503;
        console.error("Generation request failed", { id, status });
        if (!closed) controller.enqueue(encoder.encode(`\n${JSON.stringify({ ok: false, error: e instanceof RequestError ? e.message : "Generation could not complete. Please retry.", retryable: status === 503, status })}\n`));
      } finally {
        clearInterval(keepalive);
        if (!closed) { closed = true; controller.close(); }
      }
    },
    cancel() { closed = true; abort.abort(); },
  });
  return new Response(stream, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
