// Code, not the writing model, decides each question's type, difficulty, format and the
// mistakes behind its wrong answers. The odds are the counts in the skill's rulebook.
import { store, updateJSON } from "./atomic-store";
import { generationPlan, type GenerationSlot } from "./generation-plan";
import type { GenConstraints } from "./constraints";
import { SETTINGS, SUBJECTS } from "./subjects";
import type { Format, Item, SpecPack, Tier, TierKey } from "./specpack";

export interface Assignment extends GenerationSlot { type: string; mistakes: string[]; subject?: string; keyNotLongest?: boolean }
export type Tally = Record<string, Record<string, number>>; // "Easy|MC" -> type -> questions delivered
export interface PlanOptions { mix?: { easy: number; medium: number; hard: number }; mc_pct?: number; constraints?: GenConstraints; type_weights?: Record<string, number>; tally?: Tally; random?: () => number }

const TIERS: Tier[] = ["Easy", "Medium", "Hard"];
const key = (tier: Tier) => tier.toLowerCase() as TierKey;
const tallyKey = (slot: GenerationSlot) => `${slot.tier}|${slot.format}`;
type Weights = Record<string, number>;
// In real reading questions the right choice is the longest 15-23% of the time (1,300 measured).
// Told only to avoid it, the AI never did it, so code asks for it at the real rate.
const KEY_LONGEST = .2;
const total = (w: Weights) => Object.values(w).reduce((a, b) => a + b, 0);

export function draw(weights: Weights, random: () => number = Math.random): string {
  const entries = Object.entries(weights).filter(([, w]) => w > 0);
  if (!entries.length) throw new Error("Nothing to choose from");
  let at = random() * total(Object.fromEntries(entries));
  for (const [name, w] of entries) if ((at -= w) < 0) return name;
  return entries[entries.length - 1][0];
}

// Real counts for the exact difficulty and format; wider counts only when that cell is empty.
export function typeWeights(sp: SpecPack, slot: GenerationSlot, opts: PlanOptions = {}): Weights {
  const wanted = opts.constraints?.type_tags?.length ? opts.constraints.type_tags : null;
  const types = sp.type_taxonomy.filter((t) => !wanted || wanted.includes(t.tag));
  if (opts.type_weights) {
    const chosen = Object.fromEntries(types.map((t) => [t.tag, Math.max(0, Number(opts.type_weights![t.tag]) || 0)]));
    if (total(chosen)) return chosen;
  }
  const tier = key(slot.tier);
  const everTyped = (t: SpecPack["type_taxonomy"][number]) => TIERS.reduce((n, x) => n + (t.counts?.[key(x)].SPR ?? 0), 0);
  const levels: ((t: SpecPack["type_taxonomy"][number]) => number)[] = [
    (t) => t.counts?.[tier][slot.format] ?? 0,
    // Typed-answer questions only use types that have had one at some difficulty.
    (t) => slot.format === "SPR" && everTyped(t) ? (t.counts?.[tier].MC ?? 0) + (t.counts?.[tier].SPR ?? 0) : 0,
    (t) => slot.format === "SPR" ? everTyped(t) : 0,
    (t) => (t.counts?.[tier].MC ?? 0) + (t.counts?.[tier].SPR ?? 0),
    (t) => t.weight_pct,
    () => 1,
  ];
  // A required figure rules out types that never have one, unless that leaves nothing.
  const visual = opts.constraints?.figure === "required" ? types.filter((t) => t.figure_pct) : types;
  for (const pool of [visual, types]) for (const count of levels) {
    const w = Object.fromEntries(pool.map((t) => [t.tag, count(t) * (pool === types ? 1 : t.figure_pct! / 100)]));
    if (total(w)) return w;
  }
  throw new Error("Unknown item type");
}

// Leans toward types this customer has had too few of, so the real percentages also hold in
// practice. The lean is limited: a type that keeps failing its checks can't take over.
export function balanced(weights: Weights, had: Record<string, number> = {}): Weights {
  const all = total(weights), n = Object.keys(weights).reduce((sum, t) => sum + (had[t] ?? 0), 0);
  return Object.fromEntries(Object.entries(weights).map(([t, w]) => {
    const share = w / all;
    const lean = share ? share * (n + 10) / ((had[t] ?? 0) + share * 10) : 0;
    return [t, w * Math.min(4, Math.max(.25, lean))];
  }));
}

// Mistake shares are readers' judgments that agreed 69% of the time, so they set odds, not quotas.
export function mistakeWeights(sp: SpecPack, type: string, tier: Tier): Weights {
  const A = sp.distractor_archetypes, byTier = A.per_tier_proportions[key(tier)], byType = A.per_type_proportions?.[type];
  if (byType) return Object.fromEntries(Object.entries(byType).map(([c, w]) => [c, .7 * w + .3 * (byTier[c] ?? 0)]));
  const entry = sp.type_taxonomy.find((t) => t.tag === type);
  const recipes = sp.shells.find((s) => s.tag === (entry?.shell_ref ?? type))?.distractors ?? {};
  const fits = Object.fromEntries(Object.entries(byTier).filter(([c]) => c in recipes));
  return Object.keys(fits).length >= 2 ? fits : byTier;
}

function mistakes(sp: SpecPack, type: string, slot: GenerationSlot, random: () => number): string[] {
  if (slot.format !== "MC") return [];
  const weights = { ...mistakeWeights(sp, type, slot.tier) };
  const out: string[] = [];
  while (out.length < 3 && total(weights)) {
    const pick = draw(weights, random);
    out.push(pick);
    // Two wrong choices may share a mistake; three only when nothing else is ever used.
    if (out.filter((c) => c === pick).length === 2 && Object.keys(weights).length > 1) delete weights[pick];
  }
  return out;
}

export function planItems(sp: SpecPack, count: number, opts: PlanOptions = {}): Assignment[] {
  const random = opts.random ?? Math.random, c = opts.constraints, seen = sp.calibration.tier_distribution;
  const mix = opts.mix ?? { easy: seen.easy_pct, medium: seen.medium_pct, hard: seen.hard_pct };
  const stats = sp.calibration.by_tier;
  const typed = (tier: Tier) => stats?.[key(tier)]?.typed_answer_pct ?? 0;
  const neverTyped = sp.meta.test === "Reading and Writing" || TIERS.every((t) => !typed(t));
  let slots: GenerationSlot[];
  if (count === 1) {
    // One question can't hold a mix, so its difficulty and format are drawn.
    const tiers = Object.fromEntries(TIERS.map((t) => [t, !c?.tiers?.length || c.tiers.includes(t) ? mix[key(t)] : 0]));
    const tier = (total(tiers) ? draw(tiers, random) : c!.tiers![0]) as Tier;
    const spr = opts.mc_pct == null ? typed(tier) : 100 - opts.mc_pct;
    slots = [{ tier, format: c?.formats?.length === 1 ? c.formats[0] : draw({ MC: 100 - spr, SPR: spr }, random) as Format }];
  } else {
    const mc = opts.mc_pct ?? 100 - Math.round(TIERS.reduce((sum, t) => sum + mix[key(t)] * typed(t), 0) / total(mix));
    slots = generationPlan(count, mix, mc, neverTyped, c);
  }
  const tally: Tally = structuredClone(opts.tally ?? {});
  return slots.map((slot) => {
    // Real questions at some difficulties are never typed; keep that unless the user asked for typed answers.
    const unasked = opts.mc_pct == null && !c?.formats?.length && !!stats && !typed(slot.tier);
    const s = neverTyped || unasked ? { ...slot, format: "MC" as const } : slot;
    const had = tally[tallyKey(s)] ??= {};
    const type = draw(balanced(typeWeights(sp, s, opts), had), random);
    had[type] = (had[type] ?? 0) + 1;
    // Left to itself the AI returns to a few subjects and makes the right choice the longest, so code decides both.
    const reading = sp.meta.test === "Reading and Writing", from = reading ? SUBJECTS : SETTINGS;
    return { ...s, type, mistakes: mistakes(sp, type, s, random), subject: from[Math.floor(random() * from.length)], ...(reading ? { keyNotLongest: random() >= KEY_LONGEST } : {}) };
  });
}

// Whether the right choice is clearly longer than every other one. Choices of a few words don't count.
export function keyStandsOut(item: Item): boolean {
  const sizes = Object.entries(item.options ?? {}).map(([k, v]) => [k === item.key, String(v).length] as const);
  const key = sizes.find(([right]) => right)?.[1] ?? 0, rest = Math.max(0, ...sizes.filter(([right]) => !right).map(([, n]) => n));
  return rest >= 24 && key > 1.08 * rest;
}

// Whether a written question is the one that was assigned. Mistake labels only need to
// mostly match, because the labels themselves are judgments.
export function followsPlan(item: Item, a: Assignment): boolean {
  if (item.type_tag !== a.type || item.format !== a.format || item.tier !== a.tier) return false;
  if (a.keyNotLongest && keyStandsOut(item)) return false;
  const labels = Object.entries(item.qa?.distractor_archetypes ?? {}).filter(([k, v]) => k !== item.key && v !== "KEY").map(([, v]) => v);
  if (!a.mistakes.length || !labels.length) return true;
  const left = [...a.mistakes];
  for (const label of labels) { const i = left.indexOf(label); if (i >= 0) left.splice(i, 1); }
  return left.length <= 1;
}

const tallyId = (org: string, skill: string) => `${org}/${skill}`;
export async function getTally(org: string, skill: string): Promise<Tally> {
  return await store("mix").get(tallyId(org, skill), { type: "json" }) as Tally | null ?? {};
}
export async function recordTally(org: string, skill: string, items: Item[]): Promise<void> {
  if (!items.length) return;
  await updateJSON<Tally>("mix", tallyId(org, skill), () => ({}), (current) => {
    const next = structuredClone(current);
    for (const item of items) { const row = next[tallyKey(item)] ??= {}; row[item.type_tag] = (row[item.type_tag] ?? 0) + 1; }
    return next;
  });
}
