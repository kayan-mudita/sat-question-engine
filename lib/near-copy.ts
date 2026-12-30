// Blocks questions that repeat a real one. The index holds only shortened hashes of five-word
// runs, never question text, and lives outside Git (see copyIndexPath).
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Item } from "./specpack";

type Content = Pick<Item, "stem" | "passage" | "options">;
export interface CopyIndex { version: 1; run: number; questions: { id: string; exact: string; stem: string; math: string[]; words: string[]; masked: string[] }[] }
export interface CopyMatch { id: string; share: number; kind: "same text" | "same equation" | "same wording" | "same wording, new numbers" }

const RUN = 5;
const COMMON = 3;        // A run found in this many real questions is stock SAT phrasing.
const ENOUGH = 8;        // Fewer distinctive runs than this can't show copying on their own.
const SAME_WORDING = 0.35;
const SAME_TEMPLATE = 0.6;

const hash = (s: string) => createHash("sha256").update(s).digest("base64url").slice(0, 8);
export function tokens(q: Content): string[] {
  const text = [q.passage, q.stem, ...Object.values(q.options ?? {})].join(" ").normalize("NFKC").toLowerCase()
    .replace(/\[\/?[ub]\]/g, "").replace(/[’‘]/g, "'").replace(/(\d)(?:\{,\}|,(?=\d{3}))/g, "$1")
    .replace(/\\(?:left|right|text|d?frac|cdot|quad|,|;)/g, " ");
  return text.match(/\d+(?:\.\d+)?|[a-z']+|[=<>+\-*/^]/g) ?? [];
}
const runs = (t: string[]) => [...new Set(t.slice(0, Math.max(0, t.length - RUN + 1)).map((_, i) => hash(t.slice(i, i + RUN).join(" "))))];
const mask = (t: string[]) => t.map((w) => /^\d/.test(w) ? "#" : w);
// Answer order doesn't make a question new.
const exact = (q: Content) => hash(JSON.stringify([tokens({ stem: q.stem, passage: q.passage }), Object.values(q.options ?? {}).map((o) => tokens({ stem: o! }).join(" ")).sort()]));

const numbers = (t: string[]) => t.filter((w) => /^\d/.test(w)).length;
// The question without its choices, when it has specifics of its own ("" for stock wording).
const stemOnly = (q: Content) => { const t = tokens({ stem: q.stem, passage: q.passage }); return q.passage || numbers(t) >= 2 ? hash(t.join(" ")) : ""; };
// Displayed equations with enough numbers in them that a match is no coincidence.
const equations = (q: Content) => [...new Set([...q.stem.matchAll(/\$([^$]+)\$/g)].map((m) => tokens({ stem: m[1] }))
  .filter((t) => t.includes("=") && numbers(t) >= 3).map((t) => hash(t.join(" "))))];

export function buildCopyIndex(real: (Content & { id: string })[]): CopyIndex {
  const all = real.map((q) => { const t = tokens(q); return { id: q.id, exact: exact(q), stem: stemOnly(q), math: equations(q), words: runs(t), masked: runs(mask(t)) }; });
  for (const field of ["words", "masked"] as const) {
    const seen = new Map<string, number>();
    for (const q of all) for (const h of q[field]) seen.set(h, (seen.get(h) ?? 0) + 1);
    for (const q of all) q[field] = q[field].filter((h) => seen.get(h)! < COMMON);
  }
  return { version: 1, run: RUN, questions: all };
}

type Lookup = { exact: Map<string, string[]>; math: Map<string, string[]>; words: Map<string, number[]>; masked: Map<string, number[]>; questions: CopyIndex["questions"] };
export function prepare(index: CopyIndex): Lookup {
  const out: Lookup = { exact: new Map(), math: new Map(), words: new Map(), masked: new Map(), questions: index.questions };
  index.questions.forEach((q, i) => {
    for (const h of [q.exact, q.stem]) if (h) out.exact.set(h, [...(out.exact.get(h) ?? []), q.id]);
    for (const h of q.math) out.math.set(h, [...(out.math.get(h) ?? []), q.id]);
    for (const field of ["words", "masked"] as const) for (const h of q[field]) out[field].set(h, [...(out[field].get(h) ?? []), i]);
  });
  return out;
}

export function findCopy(q: Content, index: Lookup, ignore?: string): CopyMatch | null {
  const other = (ids?: string[]) => ids?.find((id) => id !== ignore);
  const same = other(index.exact.get(exact(q))) ?? other(index.exact.get(stemOnly(q)));
  if (same) return { id: same, share: 1, kind: "same text" };
  for (const h of equations(q)) { const id = other(index.math.get(h)); if (id) return { id, share: 1, kind: "same equation" }; }
  const t = tokens(q);
  let best: CopyMatch | null = null;
  for (const [field, limit, kind, list] of [["words", SAME_WORDING, "same wording", runs(t)], ["masked", SAME_TEMPLATE, "same wording, new numbers", runs(mask(t))]] as const) {
    const hits = new Map<number, number>();
    for (const h of list) for (const i of index[field].get(h) ?? []) hits.set(i, (hits.get(i) ?? 0) + 1);
    for (const [i, n] of hits) {
      const real = index.questions[i];
      const size = Math.min(real[field].length, list.length);
      if (real.id === ignore || n < ENOUGH || n / size < limit) continue;
      if (!best || n / size > best.share) best = { id: real.id, share: n / size, kind };
    }
  }
  return best;
}

export const copyIndexPath = () => process.env.SETWISE_COPY_INDEX || path.join(process.cwd(), "private", "copy-index.json");
let loaded: { path: string; index: Lookup | null } | null = null;
export function copyIndex(): Lookup | null {
  const file = copyIndexPath();
  if (loaded?.path !== file) loaded = { path: file, index: fs.existsSync(file) ? prepare(JSON.parse(fs.readFileSync(file, "utf8"))) : null };
  return loaded.index;
}
