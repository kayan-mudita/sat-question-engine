import { NextRequest } from "next/server";
import { editorSession, canManagePool } from "@/lib/auth";
import { listSpecPacks, loadSpecPack } from "@/lib/specpack";
import { generateItems } from "@/lib/generation";
import { bankLevels, deposit } from "@/lib/itembank";
import { metered, requestHash, RequestError } from "@/lib/quota";
import { randomUUID } from "node:crypto";
export const maxDuration = 60;
export async function GET() {
  const session = await editorSession();
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try { return Response.json({ levels: await bankLevels(listSpecPacks().map((s) => s.id)), can_fill: canManagePool(session) }); }
  catch { return Response.json({ error: "Item pool unavailable" }, { status: 503 }); }
}
export async function POST(req: NextRequest) {
  const session = await editorSession();
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManagePool(session)) return Response.json({ error: "Service administrator access required" }, { status: 403 });
  const body = await req.json().catch(() => null);
  const sp = body && loadSpecPack(body.subsection_id);
  if (!sp) return Response.json({ error: "Unknown subsection" }, { status: 404 });
  if (body.count != null && (!Number.isInteger(body.count) || body.count < 1 || body.count > 3)) return Response.json({ error: "Count must be 1–3" }, { status: 400 });
  const n = body.count ?? 1;
  try {
    const result = await metered(session, req.headers.get("idempotency-key") ?? randomUUID(), requestHash({ kind: "pool", body }), n, async () => {
      const items = await generateItems(sp, { count: n }, req.signal);
      const deposited = await deposit(sp.meta.id, items);
      return { items, deposited };
    });
    return Response.json({ ok: true, generated: result.items.length, deposited: result.deposited });
  } catch (e) { return Response.json({ error: e instanceof RequestError ? e.message : "Pool fill failed" }, { status: e instanceof RequestError ? e.status : 503 }); }
}
