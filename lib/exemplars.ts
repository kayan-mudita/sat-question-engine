// Real-SAT exemplar bank. Loads vision-transcribed items from the College Board corpus
// (corpus/exemplars/transcribed/<spec_id>.json) and exposes a small, curated set per
// subsection to few-shot the generator toward authentic structure, phrasing, item-type
// distribution, and difficulty. Exemplars are CALIBRATION REFERENCES ONLY — the prompt
// instructs the model never to reproduce their passages, wording, numbers, or answers.
import fs from "fs";
import path from "path";

export interface Exemplar {
  cb_id: string;
  item_type: string;
  tier_est?: string;
  passage?: string;
  stem: string;
  options?: Record<string, string>;
  key: string;
  key_method?: string; // "mathverify" when the answer was independently confirmed by the solver
}

interface TranscribedFile {
  spec_id: string;
  items: (Exemplar & { source_credit?: string })[];
}

const DIR = path.join(process.cwd(), "corpus", "exemplars", "transcribed");

// How many exemplars to surface per subsection, and which to prefer. We prioritize
// item-type DIVERSITY (one per distinct item_type) so the model sees the real spread,
// not three near-duplicates. Verifier-confirmed math items are preferred as anchors.
const WIRE_COUNT = 3;

function load(specId: string): TranscribedFile | null {
  const f = path.join(DIR, `${specId}.json`);
  if (!fs.existsSync(f)) return null;
  try {
    return JSON.parse(fs.readFileSync(f, "utf8")) as TranscribedFile;
  } catch {
    return null;
  }
}

// Attach verifier-confirmed provenance from the sibling .derived.json if present.
function confirmedKeys(specId: string): Set<string> {
  const f = path.join(DIR, `${specId}.derived.json`);
  if (!fs.existsSync(f)) return new Set();
  try {
    const d = JSON.parse(fs.readFileSync(f, "utf8"));
    return new Set((d.results ?? []).filter((r: any) => r.status === "CONFIRMED").map((r: any) => r.cb_id));
  } catch {
    return new Set();
  }
}

export function hasExemplars(specId: string): boolean {
  const t = load(specId);
  return !!t && t.items.length > 0;
}

// Curated selection: one exemplar per distinct item_type (up to WIRE_COUNT), preferring
// verifier-confirmed anchors and covering a range of difficulty.
export function selectExemplars(specId: string, n = WIRE_COUNT): Exemplar[] {
  const t = load(specId);
  if (!t) return [];
  const confirmed = confirmedKeys(specId);
  const byType = new Map<string, Exemplar[]>();
  for (const it of t.items) {
    const arr = byType.get(it.item_type) ?? [];
    arr.push({ ...it, key_method: confirmed.has(it.cb_id) ? "mathverify" : undefined });
    byType.set(it.item_type, arr);
  }
  // Round-robin across types for maximum type diversity.
  const buckets = [...byType.values()].map((arr) =>
    arr.sort((a, b) => (b.key_method ? 1 : 0) - (a.key_method ? 1 : 0))
  );
  const out: Exemplar[] = [];
  let i = 0;
  while (out.length < n && buckets.some((b) => b.length)) {
    const b = buckets[i % buckets.length];
    if (b.length) out.push(b.shift()!);
    i++;
  }
  return out;
}

// Render the exemplar block for the system prompt. Firmly framed as reference-only.
export function exemplarBlock(specId: string): string {
  const ex = selectExemplars(specId);
  if (!ex.length) return "";
  const lines: string[] = [
    ``,
    `# REAL SAT CALIBRATION EXAMPLES (authentic College Board items — STUDY, do not copy)`,
    `Below are ${ex.length} real, released SAT items from THIS subsection. Use them to calibrate authentic structure, stem phrasing, option style, item-type mix, and difficulty. They are the ground truth for what a faithful item looks like.`,
    `HARD RULE: These are references ONLY. Do NOT reproduce or lightly paraphrase any passage, scenario, number, name, wording, or answer from them. Every item you generate must be ORIGINAL and about different specifics. Treat them as a style guide, not a template to fill in.`,
    ``,
  ];
  ex.forEach((e, i) => {
    lines.push(`--- Example ${i + 1} — type: ${e.item_type}${e.tier_est ? `, difficulty: ${e.tier_est}` : ""}${e.key_method === "mathverify" ? " (answer verified by solver)" : ""} ---`);
    if (e.passage) lines.push(`PASSAGE: ${e.passage}`);
    lines.push(`STEM: ${e.stem}`);
    if (e.options) {
      for (const L of ["A", "B", "C", "D"]) if (e.options[L] != null) lines.push(`  ${L}. ${e.options[L]}`);
    }
    lines.push(`CORRECT: ${e.key}`);
    lines.push(``);
  });
  return lines.join("\n");
}

export function readingStats(id:string){
  if(!id.startsWith("rw-"))return;
  const w=(load(id)?.items??[]).map(i=>i.passage?.trim().split(/\s+/).length||0).filter(Boolean).sort((a,b)=>a-b);
  if(!w.length)return;
  const mid=Math.floor(w.length/2);
  return {n:w.length,min:w[0],max:w[w.length-1],median:(w[mid]+w[Math.floor((w.length-1)/2)])/2};
}
