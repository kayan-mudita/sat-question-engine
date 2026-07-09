import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { saveBank, listBanks, deleteBank, type Bank } from "@/lib/store";

export async function GET() {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ banks: await listBanks(s.org) });
  } catch (e: any) {
    // Storage backend unavailable (e.g. Netlify Blobs not configured under plain `next dev`).
    // Return valid JSON with an empty list so the page renders instead of crashing.
    console.error("listBanks failed:", e?.message);
    return NextResponse.json({ banks: [], warning: "storage unavailable" });
  }
}

export async function POST(req: NextRequest) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json()) as Partial<Bank>;
  if (!body.items?.length) return NextResponse.json({ error: "no items" }, { status: 400 });
  const bank: Bank = {
    id: body.id || `bank-${Date.now()}`,
    org: s.org,
    name: body.name || "Untitled set",
    subsection_id: body.subsection_id || "",
    params: body.params || {},
    items: body.items,
    created_at: new Date().toISOString(),
    created_by: s.user,
  };
  await saveBank(bank);
  return NextResponse.json({ ok: true, id: bank.id });
}

export async function DELETE(req: NextRequest) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  await deleteBank(s.org, id);
  return NextResponse.json({ ok: true });
}
