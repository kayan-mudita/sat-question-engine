// Verification layer. Structural checks run in JS here; faithful symbolic re-solve is
// delegated to the Python service (VERIFY_SERVICE_URL) when configured. Mirrors §11 protocol.
import type { Item, SpecPack } from "./specpack";
import { structuralViolations } from "./constraints";
import type { GenConstraints } from "./constraints";

export interface VerifyResult { item_id: string; pass: boolean; notes: string[]; }
export interface VerifyOpts { constraints?: GenConstraints; }

const SPR_POS_MAX = 5;
const SPR_NEG_MAX = 6;

// A stem references a marked portion when it says "the underlined …" / "the bolded …".
const REFS_UNDERLINE = /\bunderlined\b/i;
const REFS_BOLD = /\bbold(?:ed|face)?\b/i;
const HAS_U_MARK = /\[U\][\s\S]*?\[\/U\]/;
const HAS_B_MARK = /\[B\][\s\S]*?\[\/B\]/;

export function structuralVerify(item: Item, sp: SpecPack, opts: VerifyOpts = {}): VerifyResult {
  const notes: string[] = [];

  notes.push(...structuralViolations(item, opts.constraints));

  // R&W: if the stem refers to an underlined/bolded portion, the passage must actually
  // contain exactly one matching marker (so it renders emphasized). Conversely, a stray
  // marker with no stem reference is a leak.
  if (sp.meta.test === "Reading and Writing") {
    const passage = item.passage ?? "";
    const stem = item.stem ?? "";
    const uCount = (passage.match(/\[U\][\s\S]*?\[\/U\]/g) ?? []).length;
    const bCount = (passage.match(/\[B\][\s\S]*?\[\/B\]/g) ?? []).length;
    if (REFS_UNDERLINE.test(stem) && uCount === 0) notes.push("stem references an underlined portion but passage has no [U]...[/U] marker");
    if (REFS_BOLD.test(stem) && bCount === 0) notes.push("stem references a bolded portion but passage has no [B]...[/B] marker");
    if (uCount > 1) notes.push(`passage has ${uCount} underlined spans; expected exactly 1`);
    if (uCount > 0 && !REFS_UNDERLINE.test(stem)) notes.push("passage has an [U] marker but the stem never references it");
    if ((HAS_U_MARK.test(stem) || HAS_B_MARK.test(stem))) notes.push("emphasis markers belong in the passage, not the stem");
  }

  if (item.format === "MC") {
    const opts = item.options ?? {};
    const vals = ["A", "B", "C", "D"].map((k) => (opts as any)[k]);
    if (vals.some((v) => v == null || String(v).trim() === "")) notes.push("MC missing one of 4 options");
    const norm = vals.map((v) => String(v).trim());
    if (new Set(norm).size !== norm.length) notes.push("duplicate-value leak: two options identical");
    if (!["A", "B", "C", "D"].includes(item.key)) notes.push(`MC key must be A-D, got '${item.key}'`);
    // numeric ordering (monotone) if all options parse as numbers
    const nums = norm.map(parseNum);
    if (nums.every((n) => n !== null)) {
      const arr = nums as number[];
      const asc = arr.every((n, i) => i === 0 || n >= arr[i - 1]);
      const desc = arr.every((n, i) => i === 0 || n <= arr[i - 1]);
      if (!asc && !desc) notes.push("numeric MC options not monotone");
    }
  } else if (item.format === "SPR") {
    if (item.options && Object.keys(item.options).length) notes.push("SPR should not carry options");
    const key = String(item.key).trim();
    const len = key.length;
    const neg = key.startsWith("-");
    const max = neg ? SPR_NEG_MAX : SPR_POS_MAX;
    if (len > max) notes.push(`SPR key '${key}' exceeds ${max}-char grid limit`);
    if (/[,$%]| /.test(key)) notes.push("SPR key has banned char (comma/$/%/space)");
    if (/\d+\s+\d+\/\d+/.test(key)) notes.push("SPR key looks like a mixed number (banned)");
    if (parseNum(key) === null && !key.includes("/")) notes.push("SPR key not a clean number/fraction");
  }

  if (!item.stem || item.stem.trim().length < 5) notes.push("stem too short/empty");
  // find-expression x-trap heuristic
  if (/find-expression|find_expression/.test(item.type_tag) && item.qa?.key_value) {
    const da = item.qa.distractor_archetypes ?? {};
    if (!Object.values(da).includes("PU")) notes.push("find-expression item lacks a PU (x-trap) distractor");
  }

  return { item_id: item.item_id, pass: notes.length === 0, notes };
}

function parseNum(s: string): number | null {
  if (s == null) return null;
  const t = String(s).replace(/^\$/, "").replace(/,/g, "").trim();
  if (/^-?\d+(\.\d+)?$/.test(t)) return parseFloat(t);
  const frac = t.match(/^(-?\d+)\/(\d+)$/);
  if (frac) return parseInt(frac[1]) / parseInt(frac[2]);
  return null;
}

export async function symbolicVerify(items: Item[]): Promise<Record<string, VerifyResult>> {
  const url = process.env.VERIFY_SERVICE_URL;
  if (!url) return {};
  try {
    const r = await fetch(`${url.replace(/\/$/, "")}/verify`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ items }),
      // @ts-ignore
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) return {};
    const data = (await r.json()) as { results: VerifyResult[] };
    return Object.fromEntries(data.results.map((x) => [x.item_id, x]));
  } catch {
    return {};
  }
}

export async function verifyBatch(items: Item[], sp: SpecPack, opts: VerifyOpts = {}): Promise<Item[]> {
  const sym = await symbolicVerify(items);
  return items.map((it) => {
    const s = structuralVerify(it, sp, opts);
    const symRes = sym[it.item_id];
    const notes = [...s.notes, ...(symRes?.notes ?? [])];
    const pass = s.pass && (symRes ? symRes.pass : true);
    return { ...it, qa: { ...(it.qa ?? {}), verify_pass: pass, verify_notes: notes } };
  });
}
