// Verification layer. Structural checks run in JS here; faithful symbolic re-solve is
// delegated to the Python service (VERIFY_SERVICE_URL) when configured. Mirrors §11 protocol.
import type { Item, SpecPack, VerificationCheck } from "./specpack";
import type { FigureSpec } from "./figure-spec";
import { structuralViolations } from "./constraints";
import type { GenConstraints } from "./constraints";
import { compileExpr, findIntersections, nearlyEqual } from "./mathexpr";
import { latexToExpr, verifyMathAnswer } from "./mathverify";
import { evaluate, plainMath } from "./solve";
import { verifyStatAnswer } from "./statverify";
import { verifyGeoAnswer } from "./geoverify";
import { verifyRatioAnswer } from "./ratioverify";
import { verifyStatsAnswer } from "./statsverify";
import { verifyLinearAnswer } from "./linverify";
import { geometryErrors, verifyFigureAnswer } from "./figverify";
import { verifyScatterAnswer } from "./scatterverify";
import { judgeRWResults } from "./rwjudge";
import { solveBlind } from "./mathjudge";
import { computeErrors } from "./compute";
import { copyIndex, findCopy } from "./near-copy";
import { validateItem } from "./item-validation";

// Leaked scratch work / self-correction / answer-rigging that must never appear in a
// rationale or alt text. Catches word variants ("suppressed", "reordering") but avoids
// common phrasing like "let's substitute".
const COT_MARKERS = /\bwait\b|\b(re-?engineer\w*|recomput\w*|recalculat\w*|reorder\w*|suppress\w*|scratch)\b|not clean|on second thought|let me (use|try|reorder)/i;

// Strip a leaked chain-of-thought rationale/alt rather than dropping the whole item: keep
// the clean text before the first scratch-work marker, else blank it (rationale/alt are
// optional; a correct question with no explanation beats a confusing one).
export function sanitizeItem(item: Item): Item {
  // Blank entirely if it contains scratch work — the pre-marker text may itself be a wrong
  // intermediate, so a clean question with no explanation is safer than a confusing one.
  const clean = (s?: string): string | undefined => (s && COT_MARKERS.test(s) ? undefined : s);
  const rationale = clean(item.rationale);
  const figure = item.figure?.alt ? { ...item.figure, alt: clean(item.figure.alt) } : item.figure;
  const passage = sanitizePassageFrame(item.passage);
  return { ...item, rationale, figure, passage };
}

// Words-in-Context (and any literary R&W item) uses an attribution frame like
// "The following text is from a 1912 essay …". When we generate an ORIGINAL passage we tell
// the model to use an author-less frame, but it often hedges by naming "a fictional author"
// — honest, but it breaks the illusion of a real test item. Deterministically strip that tell
// from the FIRST line only (the frame), so real passage prose is never touched.
const CONSTRUCTION_ADJ = "fictional|invented|imaginary|hypothetical|fictitious|made-up|unnamed|anonymous";
export function sanitizePassageFrame(passage?: string): string | undefined {
  if (!passage) return passage;
  const nl = passage.indexOf("\n");
  const frame = nl === -1 ? passage : passage.slice(0, nl);
  const rest = nl === -1 ? "" : passage.slice(nl);
  if (!/^\s*The following (?:text|passage|is\b)/i.test(frame)) return passage; // only touch the attribution frame
  let f = frame
    // "… by a/an/the fictional author, …"  ->  drop the whole by-clause up to the next comma/period
    .replace(new RegExp(`\\s+(?:written |composed |told |narrated )?by (?:a|an|the) (?:${CONSTRUCTION_ADJ})\\b[^.,;]*`, "gi"), "")
    // any remaining "fictional"/"invented"/… adjective on the frame line
    .replace(new RegExp(`\\b(?:${CONSTRUCTION_ADJ})\\s+`, "gi"), "")
    // tidy artifacts: doubled spaces, orphaned " ," / " ." , "a" left before a vowel is acceptable
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;])/g, "$1")
    .replace(/,\s*,/g, ",")
    // "an" left stranded before a number after dropping the adjective (e.g. "an 1923") -> "a"
    .replace(/\ban (?=\d)/g, "a ")
    .trim();
  return f + rest;
}

// For a "graph of a system → which point is the solution?" item: the correct answer must be
// an actual intersection of the two plotted functions. Returns a note if it isn't.
function checkGraphedSolution(item: Item): string | null {
  const fig = item.figure;
  if (!fig || fig.kind !== "function_graph") return null;
  const exprs = (fig.functions ?? []).map((f) => f.expr).filter(Boolean);
  if (exprs.length < 2) return null;
  const stem = (item.stem ?? "").toLowerCase();
  if (!/solution|intersect/.test(stem) || !/system/.test(stem)) return null;
  const keyText = item.format === "MC" ? item.options?.[item.key as "A" | "B" | "C" | "D"] : item.key;
  // "(-7/2, 9/2)" and "\left(-\frac{7}{2}, \frac{9}{2}\right)" are read as two values.
  const pair = String(keyText ?? "").replace(/\$|\\left|\\right|[a-z]\s*=/gi, "").trim().replace(/^\((.*)\)$/s, "$1").split(/,(?!\d{3}(?!\d))/);
  const values = pair.map((part) => { const expr = latexToExpr(part.trim()); return expr ? evaluate(expr) : null; });
  if (values.some((v) => v === null)) return null;
  const nums = values as number[];

  const fA = compileExpr(exprs[0]); const fB = compileExpr(exprs[1]);
  if (!fA || !fB) return null;
  const [xMin, xMax] = fig.xRange;
  const inters = findIntersections(fA, fB, xMin - 2, xMax + 2);
  if (!inters.length) return null; // can't verify (no intersection found in range)

  const isSolution = nums.length >= 2
    ? inters.some((p) => nearlyEqual(p.x, nums[0]) && nearlyEqual(p.y, nums[1]))
    : inters.some((p) => nearlyEqual(p.x, nums[0]) || nearlyEqual(p.y, nums[0]));
  return isSolution ? "" : "the marked correct answer is not an actual solution of the graphed system";
}

// Collect every numeric value a data figure actually contains (bars, series, points,
// raw values, numeric table cells) — used to check a data question's answer is faithful.
function figureNumbers(fig?: FigureSpec): number[] {
  if (!fig) return [];
  const out: number[] = [];
  if (fig.kind === "data_plot") {
    fig.bars?.forEach((b) => out.push(b.value));
    fig.series?.forEach((s) => s.values?.forEach((v) => out.push(v)));
    fig.points?.forEach((p) => { out.push(p.x); out.push(p.y); });
    fig.values?.forEach((v) => out.push(v));
  } else if (fig.kind === "table") {
    fig.rows?.forEach((r) => r.forEach((c) => {
      const n = typeof c === "number" ? c : parseFloat(String(c).replace(/[,%$\s]/g, ""));
      if (Number.isFinite(n)) out.push(n);
    }));
  }
  return out;
}

function citedNumbers(text: string): number[] {
  return (text.replace(/(\d),(?=\d{3}(?!\d))/g, "$1").match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number).filter((n) => Number.isFinite(n));
}

function nearAny(n: number, vals: number[]): boolean {
  return vals.some((v) => Math.abs(n - v) <= Math.max(1, 0.05 * Math.abs(v)) || Math.round(n) === Math.round(v));
}

export interface VerifyResult { item_id: string; pass: boolean; notes: string[]; }
export interface VerifyOpts { constraints?: GenConstraints; skipExternal?: boolean; signal?: AbortSignal; }

const SPR_POS_MAX = 5;
const SPR_NEG_MAX = 6;

// A stem references a marked portion when it says "the underlined …" / "the bolded …".
const REFS_UNDERLINE = /\bunderlined\b/i;
const REFS_BOLD = /\bbold(?:ed|face)?\b/i;
const HAS_U_MARK = /\[U\][\s\S]*?\[\/U\]/;
const HAS_B_MARK = /\[B\][\s\S]*?\[\/B\]/;

const GRAMMAR = new Set(["rw-boundaries", "rw-form-structure-sense"]);
const plainWords = (s: string) => s.toLowerCase().match(/[a-z']+/g) ?? [];
// A fill-in question needs one blank, choices that don't repeat the words around it, and
// choices of the same kind. No real question of these skills breaks these rules.
export function blankErrors(item: Item): string[] {
  const parts = (item.passage ?? "").split(/_{3,}/), choices = Object.values(item.options ?? {}).map(String);
  if (parts.length !== 2) return [`fill-in question has ${parts.length - 1} blanks; expected exactly 1`];
  const before = plainWords(parts[0]).at(-1), after = plainWords(parts[1])[0], out: string[] = [];
  if (before && choices.filter((c) => plainWords(c)[0] === before).length >= 3 || after && choices.filter((c) => plainWords(c).at(-1) === after).length >= 3) out.push("the choices repeat a word printed next to the blank");
  const sizes = choices.map((c) => c.split(/\s+/).length).sort((a, b) => a - b);
  if (sizes.length === 4 && sizes[3] > 2.5 * sizes[2]) out.push("one choice is a different kind of text from the others");
  return out;
}

export function structuralVerify(item: Item, sp: SpecPack, opts: VerifyOpts = {}): VerifyResult {
  const notes: string[] = validateItem(item);
  if (notes.length) return { item_id: item?.item_id ?? "invalid", pass: false, notes };

  notes.push(...structuralViolations(item, opts.constraints));
  if (!sp.type_taxonomy.some((type) => type.tag === item.type_tag)) notes.push("Unknown item type for subsection");

  // R&W: if the stem refers to an underlined/bolded portion, the passage must actually
  // contain exactly one matching marker (so it renders emphasized). Conversely, a stray
  // marker with no stem reference is a leak.
  if (sp.meta.test === "Reading and Writing") {
    if (item.format !== "MC") notes.push("Reading and Writing requires multiple choice");
    if (!item.passage?.trim()) notes.push("Reading and Writing requires a passage");
    const passage = item.passage ?? "";
    const stem = item.stem ?? "";
    const uCount = (passage.match(/\[U\][\s\S]*?\[\/U\]/g) ?? []).length;
    const bCount = (passage.match(/\[B\][\s\S]*?\[\/B\]/g) ?? []).length;
    // A meaning-in-context item legitimately underlines the target the stem quotes
    // (e.g. stem: what does the word "disturbed" mean?  passage: …not in the least [U]disturbed[/U]…),
    // even though the stem never says the literal word "underlined".
    const uText = (passage.match(/\[U\]([\s\S]*?)\[\/U\]/)?.[1] ?? "").trim().toLowerCase();
    const stemQuotes = [...stem.matchAll(/["“”']([^"“”']+)["“”']/g)].map((m) => m[1].trim().toLowerCase());
    const quotedMatchesU = !!uText && stemQuotes.some((q) => q === uText || uText.includes(q) || q.includes(uText));
    if (REFS_UNDERLINE.test(stem) && uCount === 0) notes.push("stem references an underlined portion but passage has no [U]...[/U] marker");
    if (REFS_BOLD.test(stem) && bCount === 0) notes.push("stem references a bolded portion but passage has no [B]...[/B] marker");
    if (uCount > 1) notes.push(`passage has ${uCount} underlined spans; expected exactly 1`);
    if (uCount > 0 && !REFS_UNDERLINE.test(stem) && !quotedMatchesU) notes.push("passage has an [U] marker but the stem never references it");
    if ((HAS_U_MARK.test(stem) || HAS_B_MARK.test(stem))) notes.push("emphasis markers belong in the passage, not the stem");

    if (GRAMMAR.has(sp.meta.id)) notes.push(...blankErrors(item));

    // Quantitative Command of Evidence: must carry a data figure, and the correct
    // option's cited numbers must actually appear in that figure (data faithfulness).
    if (sp.meta.id === "rw-command-of-evidence" && /^quantitative/i.test(item.type_tag)) {
      const fig = item.figure;
      if (!fig || (fig.kind !== "data_plot" && fig.kind !== "table")) {
        notes.push("quantitative Command of Evidence item has no data figure (table/bar/line)");
      } else {
        // A choice may cite a value from the figure or the difference between two of them.
        const shown = figureNumbers(fig);
        const figNums = [...shown, ...shown.flatMap((a, i) => shown.slice(i + 1).map((b) => Math.abs(a - b)))];
        const keyText = item.options?.[item.key as "A" | "B" | "C" | "D"];
        if (figNums.length && keyText) {
          const cited = citedNumbers(keyText);
          if (cited.length && !cited.some((c) => nearAny(c, figNums))) {
            notes.push("key option cites values not present in the figure (data unfaithful)");
          }
        }
      }
    }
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
      if (new Set(arr).size !== arr.length) notes.push("Two options have the same numeric value");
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
    if (parseNum(key) === null) notes.push("SPR key not a clean number/fraction");
  }

  notes.push(...geometryErrors(item));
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
  if (/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(t)) return parseFloat(t);
  const frac = t.match(/^(-?\d+)\/(\d+)$/);
  if (frac) return Number(frac[2]) === 0 ? null : parseInt(frac[1]) / parseInt(frac[2]);
  return null;
}

export async function symbolicVerify(items: Item[], signal?: AbortSignal): Promise<Record<string, VerifyResult>> {
  const url = process.env.VERIFY_SERVICE_URL;
  if (!url) return {};
  try {
    const r = await fetch(`${url.replace(/\/$/, "")}/verify`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ items }),
      // @ts-ignore
      signal: AbortSignal.any([AbortSignal.timeout(20000), ...(signal ? [signal] : [])]),
    });
    if (!r.ok) return {};
    const data = (await r.json()) as { results: VerifyResult[] };
    return Object.fromEntries(data.results.map((x) => [x.item_id, x]));
  } catch {
    return {};
  }
}

// Raised whenever the checks change, so questions stored under older checks are not reused.
export const VERIFIER_VERSION = 3;

// Checkers read ASCII math; typographic minus signs and "1,350"-style numbers are normalized once here.
function readable(item: Item): Item {
  const text = (s?: string) => s == null ? s : s.replace(/\[\/?[UB]\]/g, "").replace(/[−–](?=\s*[\d$\\.a-zA-Z(])/g, "-");
  const options = item.options && Object.fromEntries(Object.entries(item.options).map(([k, v]) => [k, text(v)]));
  return { ...item, stem: text(item.stem)!, options, key: item.format === "SPR" ? plainMath(item.key) : item.key };
}

export function answerChecks(raw: Item): VerificationCheck[] {
  const item = readable(raw);
  const checks: [string, (item: Item) => string | null][] = [
    ["graphed-system", checkGraphedSolution], ["math", verifyMathAnswer],
    ["statistical", verifyStatAnswer], ["geometry", verifyGeoAnswer],
    ["ratio", verifyRatioAnswer], ["data", verifyStatsAnswer],
    ["linear", verifyLinearAnswer], ["figure", verifyFigureAnswer],
    ["scatterplot", verifyScatterAnswer],
  ];
  return checks.map(([checker, check]) => {
    try {
      const note = check(item);
      if (note === "" && item.format === "MC") {
        const matches = ["A", "B", "C", "D"].filter((key) => check({ ...item, key }) === "");
        if (matches.length > 1) return { checker, status: "failed", note: "Multiple answer choices satisfy the answer check" };
      }
      return { checker, status: note === null ? "abstained" : note === "" ? "confirmed" : "failed", note: note || undefined };
    } catch { return { checker, status: "unavailable", note: `${checker} check could not complete` }; }
  });
}

export async function verifyBatch(items: Item[], sp: SpecPack, opts: VerifyOpts = {}): Promise<Item[]> {
  // Validate shape before any checker/provider consumes model-controlled fields.
  const structural = items.map((item) => structuralVerify(item, sp, opts));
  const valid = items.filter((_, i) => structural[i].pass);
  let sym: Record<string, VerifyResult> = {};
  let symbolicUnavailable = false;
  if (!opts.skipExternal && process.env.VERIFY_SERVICE_URL && valid.length) {
    sym = await symbolicVerify(valid, opts.signal);
    symbolicUnavailable = Object.keys(sym).length === 0;
  }
  const judgeOn = !opts.skipExternal && process.env.SAT_RW_JUDGE !== "0" && sp.meta.test === "Reading and Writing";
  const verdicts = judgeOn ? await judgeRWResults(valid, opts.signal) : {};
  const real = copyIndex();
  return Promise.all(items.map(async (written, index) => {
    const structure = structural[index];
    const { compute, ...qa } = written.qa ?? {};
    const item: Item = { ...written, qa };
    const checks: VerificationCheck[] = structure.pass && sp.meta.test === "Math" ? answerChecks(item) : [];
    if (structure.pass && compute) checks.push(...computeErrors(written).map((note) => ({ checker: "arithmetic", status: "failed" as const, note })));
    const copy = structure.pass && real ? findCopy(item, real) : null;
    if (copy) checks.push({ checker: "near-copy", status: "failed", note: `Too close to real question ${copy.id} (${copy.kind})` });
    const symbolic = sym[item.item_id];
    if (symbolic) checks.push({ checker: "symbolic", status: !symbolic.pass ? "failed"
      : symbolic.notes.some((n) => n.startsWith("symbolic-ok:")) ? "confirmed" : "abstained", note: symbolic.notes.join("; ") });
    else if (symbolicUnavailable) checks.push({ checker: "symbolic", status: "unavailable", note: "Symbolic service unavailable" });
    const judge = verdicts[item.item_id];
    if (judge) checks.push({ checker: "rw-judge", status: judge.status === "wrong" || judge.status === "ambiguous" ? "failed"
      : judge.status === "confirmed" ? "confirmed" : judge.status === "unavailable" ? "unavailable" : "abstained", note: judge.note });
    // Pay for the second solver only when nothing has settled the answer yet.
    if (structure.pass && sp.meta.test === "Math" && !opts.skipExternal && !checks.some((c) => c.status === "failed" || c.status === "confirmed")) {
      const second = await solveBlind(item, opts.signal);
      if (second) checks.push(second);
    }
    const verification = !structure.pass || checks.some((c) => c.status === "failed") ? "failed"
      : checks.some((c) => c.status === "confirmed") ? "confirmed"
      : checks.some((c) => c.status === "unavailable") ? "unavailable" : "unchecked";
    return { ...item, qa: { ...(item.qa ?? {}), verification, verifier_version: VERIFIER_VERSION,
      structural_pass: structure.pass, checks,
      verify_pass: verification === "confirmed" ? true : verification === "failed" ? false : undefined,
      verify_notes: [...structure.notes, ...checks.flatMap((c) => c.note ? [c.note] : [])],
    } };
  }));
}
