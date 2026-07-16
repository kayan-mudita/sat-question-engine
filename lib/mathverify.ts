// Independent math-answer verification, applied across math subsections: parse the
// equation(s) from an item's stem, compute the true solution, and confirm the keyed answer
// is actually correct. Deliberately CONSERVATIVE — if anything can't be parsed cleanly it
// returns null (no opinion), so a valid item is never wrongly dropped.
import type { Item } from "./specpack";
import { compileExpr, findIntersections, nearlyEqual, expressionsEquivalent } from "./mathexpr";

// Convert a LaTeX/SAT math fragment to a compileExpr-compatible expression, or null if it
// contains anything we don't confidently understand.
export function latexToExpr(input: string): string | null {
  let t = input.trim();
  if (!t) return null;
  t = t.replace(/\$/g, "").replace(/\\left|\\right/g, "").replace(/\\[!,;:> ]/g, " ").trim();
  // Convert exponent/sqrt braces to parens FIRST so \frac's args are brace-free.
  t = t.replace(/\^\s*\{([^{}]*)\}/g, "^($1)");   // x^{2} -> x^(2)
  t = t.replace(/\\sqrt\s*\{([^{}]*)\}/g, "sqrt($1)");
  t = t.replace(/\\cdot|\\times/g, "*").replace(/\\div/g, "/");
  // \frac{a}{b} -> ((a)/(b)), iterate for nesting
  for (let i = 0; i < 6; i++) {
    const n = t.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "(($1)/($2))");
    if (n === t) break; t = n;
  }
  t = t.replace(/[{}]/g, "");
  if (/\\[a-zA-Z]+/.test(t)) return null; // unknown command remains → give up
  // implicit multiplication
  t = t.replace(/(\d)\s*([a-zA-Z(])/g, "$1*$2");  // 3x, 3(
  t = t.replace(/([a-zA-Z)])\s*\(/g, "$1*(");     // x(, )(
  t = t.replace(/\)\s*([a-zA-Z0-9])/g, ")*$1");   // )x, )3
  t = t.replace(/\b(sqrt|abs|sin|cos|tan|log|ln|exp)\*\(/g, "$1("); // undo mult inside fn calls
  t = t.replace(/\s+/g, "");
  if (t === "" || /[^0-9a-zA-Z+\-*/^().]/.test(t)) return null;
  return t;
}

// Pull "lhs = rhs" equations out of the $...$ math spans of a string.
export function extractEquations(text: string): { L: string; R: string }[] {
  const spans = text.match(/\$[^$]*\$/g) ?? [];
  const out: { L: string; R: string }[] = [];
  for (const sp of spans) {
    const inner = sp.replace(/\$/g, "");
    if (!inner.includes("=") || /[<>≤≥≠]/.test(inner)) continue; // equalities only, no inequalities
    const parts = inner.split("=");
    if (parts.length !== 2) continue;
    const L = latexToExpr(parts[0]);
    const R = latexToExpr(parts[1]);
    if (L && R) out.push({ L, R });
  }
  return out;
}

function varsIn(expr: string): Set<string> {
  const s = new Set<string>();
  for (const m of expr.matchAll(/[a-zA-Z]+/g)) {
    const w = m[0];
    if (["sqrt", "abs", "sin", "cos", "tan", "log", "ln", "exp", "pi", "e"].includes(w)) continue;
    for (const ch of w) if (/[a-z]/i.test(ch)) s.add(ch);
  }
  return s;
}

// Evaluate f(x) = L - R as a single-variable function of `v`, or null if not single-var-in-v.
function asFnOf(L: string, R: string, v: string): ((x: number) => number) | null {
  const vars = new Set([...varsIn(L), ...varsIn(R)]);
  vars.delete(v);
  if (vars.size > 0) return null; // other variables present
  return compileExpr(`(${L})-(${R})`.replace(new RegExp(`\\b${v}\\b`, "g"), "x"));
}

function keyNums(item: Item): number[] {
  const keyText = item.format === "MC" ? item.options?.[item.key as "A" | "B" | "C" | "D"] : item.key;
  return String(keyText ?? "").match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
}

// Case 0: function evaluation — "f is defined by f(x) = EXPR … what is f(k)?" Evaluate EXPR
// at x=k and confirm the keyed value. Returns null if this isn't a function-evaluation item.
function verifyFunctionEval(item: Item, stem: string): string | null {
  const spans = (stem.match(/\$[^$]*\$/g) ?? []).map((s) => s.replace(/\$/g, "").replace(/\s+/g, ""));
  let fname = "", vName = "", exprLatex = "";
  for (const s of spans) {
    const m = s.match(/^([a-zA-Z])\(([a-zA-Z])\)=(.+)$/);
    if (m && !m[3].includes("=")) { fname = m[1]; vName = m[2]; exprLatex = m[3]; break; }
  }
  if (!fname) return null;
  // The asked evaluation f(number) somewhere in the stem (take the last, i.e. the question).
  const evals = [...stem.replace(/\$/g, "").matchAll(new RegExp(`${fname}\\(\\s*(-?\\d+(?:\\.\\d+)?)\\s*\\)`, "g"))].map((m) => Number(m[1]));
  if (!evals.length) return null;
  const input = evals[evals.length - 1];
  const js = latexToExpr(exprLatex);
  if (!js) return null;
  const g = compileExpr(js.replace(new RegExp(`\\b${vName}\\b`, "g"), "x"));
  if (!g) return null;
  const nums = keyNums(item);
  if (nums.length !== 1) return null;
  let val: number;
  try { val = g(input); } catch { return null; }
  if (!Number.isFinite(val)) return null;
  return nearlyEqual(val, nums[0]) ? "" : `the keyed value does not equal ${fname}(${input}) from the given definition`;
}

// Case E: "which is equivalent to <EXPR>?" — the keyed OPTION must be algebraically
// equivalent to the source expression (checked by numeric identity sampling).
function verifyEquivalence(item: Item, stem: string): string | null {
  if (!/\bequivalent\b/i.test(stem) || item.format !== "MC") return null;
  const spanExprs = (stem.match(/\$[^$]*\$/g) ?? [])
    .map((s) => s.replace(/\$/g, ""))
    .filter((s) => !s.includes("=") && !/[<>≤≥]/.test(s));
  // Prefer the expression right after "equivalent to"; else the sole variable-bearing span.
  let srcLatex: string | null = null;
  const after = stem.match(/equivalent to\s*\$([^$]*)\$/i);
  if (after) srcLatex = after[1];
  else {
    const withVar = spanExprs.filter((s) => /[a-zA-Z]/.test(s.replace(/\\(frac|cdot|times|sqrt|div|left|right|pi)/g, "")));
    if (withVar.length === 1) srcLatex = withVar[0];
  }
  if (!srcLatex) return null;
  const src = latexToExpr(srcLatex);
  const keyText = item.options?.[item.key as "A" | "B" | "C" | "D"] ?? "";
  const keyLatex = (keyText.match(/\$([^$]*)\$/)?.[1] ?? keyText).replace(/[<>≤≥]/g, "");
  const cand = latexToExpr(keyLatex);
  if (!src || !cand) return null;
  const uniqVars = [...new Set([...varsIn(src), ...varsIn(cand)])];
  if (uniqVars.length === 0) return null;
  const eq = expressionsEquivalent(src, cand, uniqVars);
  if (eq === null) return null;
  return eq ? "" : "the keyed option is not equivalent to the expression in the stem";
}

// Returns a note if the keyed answer is DEFINITELY wrong, "" if it checks out, or null if
// the item couldn't be verified (unparseable, multi-variable, non-numeric key, etc.).
export function verifyMathAnswer(item: Item): string | null {
  const stem = item.stem ?? "";

  const equiv = verifyEquivalence(item, stem);
  if (equiv !== null) return equiv;

  const feval = verifyFunctionEval(item, stem);
  if (feval !== null) return feval;

  const asksSolution = /\b(solution|satisfies|solve|possible value|root of)\b|value of \$/i.test(stem);
  if (!asksSolution) return null;
  const eqs = extractEquations(stem);
  if (!eqs.length) return null;

  const nums = keyNums(item);
  if (!nums.length) return null;

  // Case 1: a system of two "y = f(x)" equations → the answer is an intersection.
  const yEqs = eqs.filter((e) => e.L.trim() === "y" || e.R.trim() === "y");
  if (yEqs.length >= 2) {
    const toFx = (e: { L: string; R: string }) => (e.L.trim() === "y" ? e.R : e.L);
    // Both sides are y = f(x); the non-y side is already a function of x.
    if (varsIn(toFx(yEqs[0])).size !== 1 || varsIn(toFx(yEqs[1])).size !== 1) return null;
    const fA = compileExpr(toFx(yEqs[0]));
    const fB = compileExpr(toFx(yEqs[1]));
    if (!fA || !fB) return null;
    const inters = findIntersections(fA, fB, -30, 30);
    if (!inters.length) return null;
    const ok = nums.length >= 2
      ? inters.some((p) => nearlyEqual(p.x, nums[0]) && nearlyEqual(p.y, nums[1]))
      : inters.some((p) => nearlyEqual(p.x, nums[0]) || nearlyEqual(p.y, nums[0]));
    return ok ? "" : "the keyed answer is not a solution of the system in the stem";
  }

  // Single-variable equation cases.
  if (nums.length === 1) {
    const eq = eqs.find((e) => new Set([...varsIn(e.L), ...varsIn(e.R)]).size === 1);
    if (!eq) return null;
    const v = [...new Set([...varsIn(eq.L), ...varsIn(eq.R)])][0];
    const f = asFnOf(eq.L, eq.R, v);
    if (!f) return null;
    const zero = () => 0;
    const roots = findIntersections(f, zero, -200, 200).map((p) => p.x);
    if (!roots.length) return null;

    // Case 3: "value of <EXPR>" where EXPR is a derived expression in v (not the bare var).
    const askM = stem.match(/value of\s*\$([^$]*)\$/i);
    const askExpr = askM ? askM[1] : null;
    if (askExpr && askExpr.includes(v) && !askExpr.includes("=") && askExpr.trim() !== v) {
      const js = latexToExpr(askExpr);
      if (js && varsIn(js).size === 1 && varsIn(js).has(v)) {
        const g = compileExpr(js.replace(new RegExp(`\\b${v}\\b`, "g"), "x"));
        if (!g) return null;
        const hit = roots.some((r) => { try { return nearlyEqual(g(r), nums[0]); } catch { return false; } });
        return hit ? "" : "the keyed value does not match the asked expression at the equation's solution";
      }
      return null; // couldn't parse the asked expression → abstain
    }

    // Case 2: the answer is the variable itself → must be a root.
    if (eqs.length === 1) {
      const hit = roots.some((r) => nearlyEqual(r, nums[0]));
      return hit ? "" : "the keyed value does not satisfy the equation in the stem";
    }
  }

  return null;
}
