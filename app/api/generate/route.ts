import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { loadSpecPack, type Item } from "@/lib/specpack";
import { assemblePrompt, type GenParams } from "@/lib/prompt";
import { generateJSON, extractJSONArray, hasKey } from "@/lib/anthropic";
import { verifyBatch, sanitizeItem } from "@/lib/verify";
import { hasHardConstraint, matchesStructural } from "@/lib/constraints";
import { randomizeAnswerKey } from "@/lib/answer-balance";
import { supportsSourcePassages } from "@/lib/rw-source";
import { pickPassages, pickPairs, needsPairs } from "@/lib/corpus";
import { addUsage, getUsage, recordRun, getRecentTopics, addRecentTopics } from "@/lib/store";
import { withdraw } from "@/lib/itembank";

export const maxDuration = 60;

// Subsections whose items are dropped-and-regenerated on any verification failure (not
// just flagged) — where a wrong answer is worse than a retry and we have a deterministic
// answer check: graph-of-a-system, solvable algebra, and PSDA scale-up/margin-of-error
// (verified by lib/statverify.ts).
const STRICT_SUBSECTIONS = new Set([
  "alg-systems-linear-eq", "adv-nonlinear-eq-systems",
  "alg-linear-eq-one-var", "adv-nonlinear-functions",
  "adv-equivalent-expressions", "alg-linear-functions", "alg-linear-eq-two-var",
  "alg-linear-inequalities",
  "psda-sample-stats-margin-error", "psda-percentages",
  "psda-ratios-rates-proportions-units", "psda-one-variable-data", "psda-probability",
  "geo-circles", "geo-right-triangles-trig", "geo-area-volume", "geo-lines-angles-triangles",
]);

// Per-request cap. The client loops to reach larger totals. One item per request keeps
// each serverless invocation well under the platform's ~26s execution limit — a 2-item
// hard-math chunk was still running 24-28s and getting killed mid-stream. Tunable via
// SAT_CHUNK_CAP if a deployment has a higher function timeout.
const CHUNK_CAP = Number(process.env.SAT_CHUNK_CAP) || 1;

function jsonLine(obj: unknown) {
  return new TextEncoder().encode("\n" + JSON.stringify(obj) + "\n");
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { subsection_id?: string; avoid_topics?: string[]; source?: "original" | "public-domain" } & GenParams;
  const { subsection_id } = body;
  const constrained = hasHardConstraint(body.constraints);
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
    constraints: body.constraints,
  };

  // Real public-domain passages: when requested for an eligible R&W subsection, pull n
  // texts (or themed pairs for cross-text) from the corpus and have the model build its
  // questions on them. Falls back to AI-original passages if the corpus can't supply n.
  const useSource = body.source === "public-domain" && supportsSourcePassages(subsection_id);
  let pickedAttributions: string[] = [];
  if (useSource) {
    const picked = needsPairs(subsection_id)
      ? pickPairs(n, avoidTopics ?? []).map(([a, b]) => ({
          text1: a.text, text2: b.text,
          attribution: `Text 1 ${a.attribution}  Text 2 ${b.attribution}`,
        }))
      : pickPassages(n, avoidTopics ?? []).map((p) => ({ text: p.text, attribution: p.attribution }));
    params.source_passages = picked;
    pickedAttributions = picked.map((p) => p.attribution);
  }
  const sourceShort = useSource && pickedAttributions.length < n;

  // Stream keepalive whitespace while we work, then the final JSON line. This
  // prevents the platform's idle-connection timeout from killing a slow LLM call.
  // Vetted item bank: a plain request (no hard constraints, no source passages, default
  // type weights) is served instantly from the pre-verified pool when stocked. Bank items
  // are single-use — consumed on withdraw — so no two orgs receive the same question.
  // Any shortfall falls through to live generation below.
  const bankEligible = !constrained && !useSource && !body.type_weights;
  let bankItems: Item[] = [];
  if (bankEligible) {
    bankItems = await withdraw(subsection_id, n, body.difficulty_mix).catch(() => []);
  }
  if (bankItems.length >= n) {
    const items = bankItems.slice(0, n).map((it, i) => ({
      ...it,
      item_id: `${sp.meta.item_code_prefix ?? "ITEM"}-${String(i + 1).padStart(3, "0")}`,
    }));
    await addUsage(session.org, items.length).catch(() => {});
    await recordRun({
      id: `${Date.now()}-${Math.round(Math.random() * 1e6)}`,
      org: session.org, subsection_id, count: items.length, passed: items.length,
      created_at: new Date().toISOString(), created_by: session.user,
    }).catch(() => {});
    return Response.json({ ok: true, subsection: sp.meta.subsection, items, passed: items.length, total: items.length, requested: n, shortfall: false, from_bank: true });
  }

  const stream = new ReadableStream({
    async start(controller) {
      const ka = setInterval(() => {
        try { controller.enqueue(new TextEncoder().encode(" ")); } catch { /* closed */ }
      }, 3000);
      try {
        // Fill to n items. When a hard constraint is active (image / format / tier /
        // item-type), verified items that don't match are dropped and we re-request the
        // shortfall, so the caller reliably gets n matching items instead of best-effort.
        // Cap sequential LLM calls per request so a constrained top-up can't run long
        // enough to hit the platform execution limit.
        // Subsections where an unverified item (e.g. a graphed "solution" that isn't a real
        // intersection, or a rationale full of scratch work) is dropped and regenerated,
        // rather than shown — these were producing mathematically wrong questions.
        // NOTE: strict does NOT increase attempts — stacking multiple slow LLM calls in one
        // serverless request blows the execution limit. It only DROPS failed items here; the
        // client re-requests to refill (each client request = one LLM call, under the limit).
        // R&W items are strict too: the independent answer judge (in verifyBatch) sets
        // verify_pass=false on a wrong/ambiguous key, and those are dropped-and-regenerated.
        const strict = STRICT_SUBSECTIONS.has(subsection_id) || isRW;
        const MAX_ATTEMPTS = constrained ? 2 : 1;
        let collected: Item[] = bankItems; // partial bank hits count toward n; only the shortfall is generated live
        for (let attempt = 0; attempt < MAX_ATTEMPTS && collected.length < n; attempt++) {
          const need = n - collected.length;
          const { system, user } = assemblePrompt(sp, { ...params, count: need });
          const raw = await generateJSON(system, user, Math.min(16000, 1400 * need));
          let batch = (extractJSONArray(raw) as Item[]).map(randomizeAnswerKey).map(sanitizeItem);
          batch = await verifyBatch(batch, sp, { constraints: body.constraints });
          if (constrained) batch = batch.filter((it) => matchesStructural(it, body.constraints));
          if (strict) batch = batch.filter((it) => it.qa?.verify_pass !== false);
          collected = collected.concat(batch);
        }
        // Renumber to a clean contiguous sequence (multiple attempts may collide on ids).
        let items = collected.slice(0, n).map((it, i) => ({
          ...it,
          item_id: `${sp.meta.item_code_prefix ?? "ITEM"}-${String(i + 1).padStart(3, "0")}`,
          // Backfill the source credit by position if the model dropped it.
          attribution: it.attribution || (useSource ? pickedAttributions[i] : undefined),
          // If a system (math) item's messy rationale was stripped, give a clean generic
          // method. R&W is strict too now, but this math phrasing must never apply to it.
          rationale: it.rationale || (strict && !isRW
            ? "Substitute one equation into the other to eliminate a variable, solve, and choose the intersection point that appears among the options."
            : it.rationale),
        }));

        const passed = items.filter((it) => it.qa?.verify_pass !== false).length;
        const shortfall = (constrained && items.length < n) || sourceShort;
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

        controller.enqueue(jsonLine({ ok: true, subsection: sp.meta.subsection, items, passed, total: items.length, requested: n, shortfall }));
      } catch (e: any) {
        const msg = e?.message || "generation failed";
        controller.enqueue(jsonLine({ ok: false, error: msg, retryable: /tim(e|ed)\s*out|abort/i.test(msg) }));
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
