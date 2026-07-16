import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { loadSpecPack, type Item } from "@/lib/specpack";
import { assemblePrompt } from "@/lib/prompt";
import { generateJSON, extractJSONArray, hasKey } from "@/lib/anthropic";
import { verifyBatch, sanitizeItem } from "@/lib/verify";
import { randomizeAnswerKey } from "@/lib/answer-balance";
import { addUsage, getUsage } from "@/lib/store";

export const maxDuration = 60;

// Regenerate ONE item — optionally nudged (harder/easier) or "a variant like this".
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!hasKey()) return Response.json({ error: "Server missing OPENROUTER_API_KEY" }, { status: 503 });

  const body = (await req.json().catch(() => ({}))) as {
    subsection_id?: string; tier?: string; type_tag?: string; nudge?: "harder" | "easier" | "variant"; like?: Item;
  };
  const { subsection_id } = body;
  if (!subsection_id) return Response.json({ error: "subsection_id required" }, { status: 400 });
  const sp = loadSpecPack(subsection_id);
  if (!sp) return Response.json({ error: "unknown subsection" }, { status: 404 });

  const used = await getUsage(session.org).catch(() => 0);
  if (used + 1 > session.limit) return Response.json({ error: "monthly limit reached" }, { status: 429 });

  const { system } = assemblePrompt(sp, { count: 1 });
  let tier = body.tier || body.like?.tier || "Medium";
  if (body.nudge === "harder") tier = "Hard";
  if (body.nudge === "easier") tier = "Easy";

  const user =
    body.nudge === "variant" && body.like
      ? `Generate ONE NEW item that is a fresh variant of this one (same type "${body.like.type_tag}", same tier "${body.like.tier}", new numbers/scenario, do not repeat it):\n${JSON.stringify(stripQA(body.like))}\nReturn a JSON array with exactly 1 element in the documented shape.`
      : `Generate exactly ONE item. tier=${tier}${body.type_tag ? `, type_tag=${body.type_tag}` : ""}. Return a JSON array with 1 element in the documented shape.`;

  try {
    const raw = await generateJSON(system, user, 6000);
    let items = (extractJSONArray(raw) as Item[]).map(randomizeAnswerKey).map(sanitizeItem);
    items = await verifyBatch(items.slice(0, 1), sp);
    await addUsage(session.org, 1).catch(() => {});
    return Response.json({ item: items[0] });
  } catch (e: any) {
    return Response.json({ error: e?.message || "failed" }, { status: 500 });
  }
}

function stripQA(it: Item): Partial<Item> {
  const { qa, ...rest } = it;
  return rest;
}
