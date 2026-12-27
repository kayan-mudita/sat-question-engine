import { difficulty } from "./difficulty";
import { randomUUID } from "node:crypto";
import { assemblePrompt, type GenParams } from "./prompt";
import { generateJSON, extractJSONArray } from "./anthropic";
import { randomizeAnswerKey } from "./answer-balance";
import { sanitizeItem, verifyBatch } from "./verify";
import { validateItem } from "./item-validation";
import { matchesStructural } from "./constraints";
import type { Item, SpecPack } from "./specpack";

// All generation entry points use the same validation and acceptance policy.
export async function generateItems(sp: SpecPack, params: GenParams, signal?: AbortSignal, instruction?: string): Promise<Item[]> {
  const { system, user } = assemblePrompt(sp, params);
  const raw = await generateJSON(system, instruction ? `${user}\n${instruction}` : user, Math.min(16000, Math.max(6000, 1400 * params.count)), undefined, signal);
  const parsed = extractJSONArray(raw).slice(0, params.count);
  const valid = (parsed.filter((item) => validateItem(item).length === 0) as Item[]).map((item) => ({ ...item, item_id: `${sp.meta.item_code_prefix ?? "ITEM"}-${randomUUID()}` }));
  const checked = await verifyBatch(valid.map(item=>{
    const rated=difficulty(sp,item.qa?.lever_scores);
    return rated ? {...item,tier:rated.tier,qa:{...item.qa,rubric_score:rated.total}} : item;
  }).map(randomizeAnswerKey).map(sanitizeItem), sp, { constraints: params.constraints, signal });
  return checked.filter((item) => item.qa?.verification !== "failed" && matchesStructural(item, params.constraints))
    .map((item) => ({ ...item, item_id: `${sp.meta.item_code_prefix ?? "ITEM"}-${randomUUID()}`, subsection_id: sp.meta.id }));
}

export function parseParams(body: any): string | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Invalid request";
  if (typeof body.subsection_id !== "string" || !/^[a-z0-9-]{1,100}$/.test(body.subsection_id)) return "Invalid subsection";
  if (body.count != null && (!Number.isInteger(body.count) || body.count < 1 || body.count > 30)) return "Count must be 1–30";
  if (body.mc_pct != null && (!Number.isFinite(body.mc_pct) || body.mc_pct < 0 || body.mc_pct > 100)) return "Invalid format mix";
  if (body.difficulty_mix != null) {
    const m = body.difficulty_mix;
    if (![m.easy, m.medium, m.hard].every((x) => Number.isFinite(x) && x >= 0) || m.easy + m.medium + m.hard <= 0) return "Invalid difficulty mix";
  }
  const c = body.constraints;
  if (c != null) {
    if (typeof c !== "object" || Array.isArray(c)) return "Invalid constraints";
    if (c.figure != null && !["any", "required"].includes(c.figure)) return "Invalid figure constraint";
    for (const [field, allowed] of [["formats", ["MC", "SPR"]], ["tiers", ["Easy", "Medium", "Hard"]]] as const) {
      if (c[field] != null && (!Array.isArray(c[field]) || c[field].length > allowed.length || !c[field].every((x: string) => (allowed as readonly string[]).includes(x)))) return `Invalid ${field}`;
    }
    if (c.type_tags != null && (!Array.isArray(c.type_tags) || c.type_tags.length > 30 || !c.type_tags.every((t: unknown) => typeof t === "string" && t.length <= 200))) return "Invalid types";
    if (c.keyword != null && (typeof c.keyword !== "string" || c.keyword.length > 200)) return "Invalid keyword";
  }
  if (body.avoid_topics != null && (!Array.isArray(body.avoid_topics) || body.avoid_topics.length > 200 || !body.avoid_topics.every((t: unknown) => typeof t === "string" && t.length <= 200))) return "Invalid topic list";
  return null;
}
