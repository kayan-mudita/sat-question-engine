// Original example questions, written for Setwise and never copied from the real ones. They show
// the writing model the style of a type and difficulty. See corpus/exemplars/original.
import fs from "node:fs";
import path from "node:path";
import { loadSpecPack, type Item, type SpecPack } from "./specpack";
import type { Assignment } from "./item-plan";

export type Exemplar = Pick<Item, "type_tag" | "format" | "tier" | "passage" | "stem" | "options" | "key" | "figure" | "rationale"> & { mistakes?: Record<string, string> };
const WIRE_COUNT = 3;

export function loadExemplars(specId: string): Exemplar[] {
  if (!/^[a-z0-9-]{1,100}$/.test(specId)) return [];
  const file = path.join(process.cwd(), "corpus", "exemplars", "original", `${specId}.json`);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) as Exemplar[] : [];
}

// Closest matches first: same type, then same difficulty. The seed rotates
// equally good examples so the model doesn't always see the same ones.
export function selectExemplars(specId: string, plan: Pick<Assignment, "type" | "tier">[] = [], seed = 0, n = WIRE_COUNT): Exemplar[] {
  const all = loadExemplars(specId);
  if (!all.length) return [];
  const turn = all.map((_, i) => all[(i + Math.abs(Math.floor(seed))) % all.length]);
  const score = (e: Exemplar) => Math.max(0, ...plan.map((p) => (e.type_tag === p.type ? 4 : 0) + (e.tier === p.tier ? 2 : 0)));
  return turn.map((e, i) => ({ e, i, s: score(e) })).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, n).map(({ e }) => e);
}

export function exemplarBlock(specId: string, plan: Pick<Assignment, "type" | "tier">[] = [], seed = 0): string {
  const examples = selectExemplars(specId, plan, seed);
  if (!examples.length) return "";
  return [``, `# EXAMPLES (original questions that show the style; do not reuse their content)`,
    `Match their length, tone, choice style and difficulty. Do not reuse their topics, scenarios, numbers, names or sentences.`,
    ...examples.flatMap((e, i) => [``, `--- Example ${i + 1}: type ${e.type_tag}, ${e.tier}, ${e.format} ---`,
      e.passage ? `PASSAGE: ${e.passage}` : "", e.figure ? `FIGURE: ${JSON.stringify(e.figure)}` : "", `STEM: ${e.stem}`,
      ...(["A", "B", "C", "D"] as const).filter((k) => e.options?.[k] != null).map((k) => `  ${k}. ${e.options![k]}${e.mistakes?.[k] ? `  [${e.mistakes[k]}]` : ""}`),
      `CORRECT: ${e.key}`]).filter((line, i) => line || i === 0)].join("\n");
}

// Passage lengths measured from the real questions, weighted across difficulties.
export function readingStats(id: string, spec: SpecPack | null = loadSpecPack(id)) {
  const tiers = Object.values(spec?.calibration.by_tier ?? {});
  if (!id.startsWith("rw-") || !tiers.length) return;
  const n = tiers.reduce((sum, t) => sum + t.questions, 0);
  return { n, min: Math.min(...tiers.map((t) => t.words.low)), max: Math.max(...tiers.map((t) => t.words.high)),
    median: Math.round(tiers.reduce((sum, t) => sum + t.words.median * t.questions, 0) / n) };
}
