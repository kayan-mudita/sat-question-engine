import { difficulty } from "@/lib/difficulty";
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { validateItem, validId, invalidateVerification } from "@/lib/item-validation";
import { verifyBatch, VERIFIER_VERSION } from "@/lib/verify";
import { proven, withProof } from "@/lib/confirmation";
import { metered, requestHash, RequestError } from "@/lib/quota";
import { loadSpecPack, type Item } from "@/lib/specpack";
import { editorSession } from "@/lib/auth";
import { saveBank, listBanks, deleteBank, type Bank } from "@/lib/store";

export const maxDuration = 60;
const RECHECK_LIMIT = 10; // Fits the time limit; press Recheck again for the rest.

export async function GET(req: NextRequest) {
  const s = await editorSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const banks = await listBanks(s.org);
    return NextResponse.json({ banks: req?.nextUrl.searchParams.get("summary") ? banks.map(({items,params,...meta})=>({...meta,count:items.length})) : banks });
  } catch (e: any) {
    // Storage backend unavailable (e.g. Netlify Blobs not configured under plain `next dev`).

    console.error("listBanks failed:", e?.message);
    return NextResponse.json({ error: "Storage unavailable" }, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  const s = await editorSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as Partial<Bank> & { recheck?: boolean };
  if (body?.name != null && (typeof body.name !== "string" || body.name.length>150)) return NextResponse.json({ error: "Invalid set name" }, { status: 400 });
  if (!Array.isArray(body?.items) || !body.items.length || body.items.length > 200) return NextResponse.json({ error: "no items" }, { status: 400 });
  if ((body.id && !validId(body.id)) || !validId(body.subsection_id) || body.items.some((item) => validateItem(item).length)) return NextResponse.json({ error: "Invalid bank or item data" }, { status: 400 });
  if (new Set(body.items.map((item) => item.item_id)).size !== body.items.length) return NextResponse.json({ error: "Duplicate item identifiers" }, { status: 400 });
  let items: Item[] = [];
  for (const item of body.items) {
    const clean = invalidateVerification(item);
    const sp = loadSpecPack(item.subsection_id ?? body.subsection_id!);
    if(sp) {
      clean.subsection_id=sp.meta.id;
      const labels=item.qa?.distractor_archetypes;
      if(labels&&item.format==="MC")clean.qa={...clean.qa,distractor_archetypes:Object.fromEntries(
        Object.entries(labels).filter(([k,v])=>/^[ABCD]$/.test(k)&&typeof v==="string"&&v.length<=240))};
      const rated=difficulty(sp,item.qa?.lever_scores);
      if(rated) clean.qa={...clean.qa,lever_scores:Object.fromEntries(sp.difficulty.levers.map(l=>[l.name,item.qa!.lever_scores![l.name]])),rubric_score:rated.total};
    }
    // An unchanged question keeps the confirmation it was generated with.
    if (sp && proven({ ...clean, qa: item.qa }, VERIFIER_VERSION)) {
      items.push({ ...clean, qa: { ...clean.qa, verification: "confirmed", verify_pass: true, verifier_version: VERIFIER_VERSION, proof: item.qa!.proof, checks: undefined, verify_notes: [] } });
      continue;
    }
    items.push(sp ? withProof((await verifyBatch([clean], sp, { skipExternal: true }))[0], VERIFIER_VERSION) : clean);
  }
  if (body.recheck === true) {
    const waiting = items.filter((q) => ["unchecked", "unavailable"].includes(q.qa?.verification ?? "") && q.subsection_id && loadSpecPack(q.subsection_id)).slice(0, RECHECK_LIMIT);
    try {
      if (waiting.length) {
        const { items: checked } = await metered(s, req.headers.get("idempotency-key") ?? randomUUID(), requestHash({ kind: "recheck", body }), waiting.length, async () => ({
          items: await Promise.all(waiting.map(async (q) => withProof((await verifyBatch([q], loadSpecPack(q.subsection_id!)!, { signal: req.signal }))[0], VERIFIER_VERSION))) }));
        const done = new Map(checked.map((q) => [q.item_id, q]));
        items = items.map((q) => done.get(q.item_id) ?? q);
      }
    } catch (e) { return NextResponse.json({ error: e instanceof RequestError ? e.message : "Recheck could not complete" }, { status: e instanceof RequestError ? e.status : 503 }); }
  }
  const bank: Bank = {
    id: body.id || `bank-${randomUUID()}`,
    org: s.org,
    name: body.name || "Untitled set",
    subsection_id: body.subsection_id || "",
    params: body.params || {},
    items,
    created_at: new Date().toISOString(),
    created_by: s.user,
  };
  await saveBank(bank);
  return NextResponse.json({ ok: true, id: bank.id });
}

export async function DELETE(req: NextRequest) {
  const s = await editorSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id");
  if (!validId(id)) return NextResponse.json({ error: "id required" }, { status: 400 });
  await deleteBank(s.org, id);
  return NextResponse.json({ ok: true });
}
