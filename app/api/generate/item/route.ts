import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { editorSession } from "@/lib/auth";
import { loadSpecPack, type Tier } from "@/lib/specpack";
import { hasKey } from "@/lib/anthropic";
import { generateItems, parseParams } from "@/lib/generation";
import { validateItem } from "@/lib/item-validation";
import { claimUnseen } from "@/lib/seen-items";
import { metered, requestHash, RequestError } from "@/lib/quota";
export const maxDuration = 60;
export async function POST(req: NextRequest) {
  const session = await editorSession();
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const invalid = parseParams(body);
  if (invalid) return Response.json({ error: invalid }, { status: 400 });
  if (body.like && validateItem(body.like).length) return Response.json({ error: "Invalid source item" }, { status: 400 });
  const sp = loadSpecPack(body.subsection_id);
  if (!sp) return Response.json({ error: "Unknown subsection" }, { status: 404 });
  if (!hasKey()) return Response.json({ error: "Generation is not configured" }, { status: 503 });
  const tier: Tier = body.nudge === "harder" ? "Hard" : body.nudge === "easier" ? "Easy" : body.tier || body.like?.tier || "Medium";
  if (!["Easy", "Medium", "Hard"].includes(tier)) return Response.json({ error: "Invalid difficulty" }, { status: 400 });
  try {
    const result = await metered(session, req.headers.get("idempotency-key") ?? randomUUID(), requestHash({ kind: "item", body }), 1, async () => {
      const format = sp.meta.test === "Reading and Writing" ? "MC" : body.like?.format;
      const type = body.type_tag || body.like?.type_tag;
      const items = await generateItems(sp, { count: 1, constraints: {
        tiers: [tier], formats: format ? [format] : undefined, type_tags: type ? [type] : undefined,
      } }, req.signal, body.nudge === "variant" && body.like
        ? `Create a fresh variant with different specifics. Reference item: ${JSON.stringify({ ...body.like, qa: undefined })}` : undefined);
      try { return { items: await claimUnseen(session.org, sp.meta.id, items) }; }
      catch { console.error("Question history write failed"); return { items }; }
    });
    if (!result.items.length) return Response.json({ error: "No acceptable item returned; try again" }, { status: 422 });
    return Response.json({ item: result.items[0] });
  } catch (e) {
    return Response.json({ error: e instanceof RequestError ? e.message : "Generation could not complete" }, { status: e instanceof RequestError ? e.status : 503 });
  }
}
