import { difficulty } from "@/lib/difficulty";
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { validateItem, validId, invalidateVerification } from "@/lib/item-validation";
import { verifyBatch } from "@/lib/verify";
import { loadSpecPack } from "@/lib/specpack";
import { editorSession } from "@/lib/auth";
import { saveBank, listBanks, deleteBank, type Bank } from "@/lib/store";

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
  const body = (await req.json().catch(() => ({}))) as Partial<Bank>;
  if (body?.name != null && (typeof body.name !== "string" || body.name.length>150)) return NextResponse.json({ error: "Invalid set name" }, { status: 400 });
  if (!Array.isArray(body?.items) || !body.items.length || body.items.length > 200) return NextResponse.json({ error: "no items" }, { status: 400 });
  if ((body.id && !validId(body.id)) || !validId(body.subsection_id) || body.items.some((item) => validateItem(item).length)) return NextResponse.json({ error: "Invalid bank or item data" }, { status: 400 });
  if (new Set(body.items.map((item) => item.item_id)).size !== body.items.length) return NextResponse.json({ error: "Duplicate item identifiers" }, { status: 400 });
  const items = [];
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
    items.push(sp ? (await verifyBatch([clean], sp, { skipExternal: true }))[0] : clean);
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
