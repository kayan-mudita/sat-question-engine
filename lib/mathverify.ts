// Independent math-answer verification, applied across math subsections: parse the
// equation(s) from an item's stem, compute the true solution, and confirm the keyed answer
// is actually correct. Deliberately CONSERVATIVE — if anything can't be parsed cleanly it
// returns null (no opinion), so a valid item is never wrongly dropped.
import type { Item } from "./specpack";
import { expressionsEquivalent } from "./mathexpr";
import { evaluate, expandCalls, identityHolds, plainMath, satisfies, solveFor, variables, type Equation, type FunctionDef } from "./solve";

const NAMED = new Set(["sqrt", "abs", "sin", "cos", "tan", "log", "ln", "exp", "pi"]);

// Convert a LaTeX/SAT math fragment to a compileExpr-compatible expression, or null if it
// contains anything we don't confidently understand.
export function latexToExpr(input: string): string | null {
  let t = plainMath(input.trim());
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
  t = t.replace(/[{}]/g, "").replace(/\\pi(?![a-zA-Z])/g, "(pi)");
  if (/\\[a-zA-Z]+/.test(t)) return null; // unknown command remains → give up
  // implicit multiplication
  t = t.replace(/(\d)\s*([a-zA-Z(])/g, "$1*$2");  // 3x, 3(
  t = t.replace(/([a-zA-Z)])\s*\(/g, "$1*(");     // x(, )(
  t = t.replace(/\)\s*([a-zA-Z0-9])/g, ")*$1");   // )x, )3
  t = t.replace(/\b(sqrt|abs|sin|cos|tan|log|ln|exp)\*\(/g, "$1("); // undo mult inside fn calls
  t = t.replace(/\s+/g, "");
  // Adjacent letters are a product: "ax" means a times x.
  t = t.replace(/[a-zA-Z]{2,}/g, (w) => NAMED.has(w) ? w : w.split("").join("*"));
  if (t === "" || /[^0-9a-zA-Z+\-*/^().]/.test(t)) return null;
  return t;
}


const same = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
const spansOf = (text: string) => [...text.matchAll(/\$([^$]*)\$/g)].map((m) => m[1].trim()).filter(Boolean);

// Everything the stem states in math: equations, function definitions, and the rest.
export function readStatements(stem: string): { equations: Equation[]; functions: Record<string, FunctionDef>; unread: boolean } {
  const functions: Record<string, FunctionDef> = {};
  const raw: [string, string][] = [];
  let unread = false;
  for (const span of spansOf(stem)) {
    if (/[<>≤≥≠]|\\(?:le|ge|lt|gt|ne)(?:q|qslant)?(?![a-zA-Z])/.test(span)) continue;
    const sides = span.split("=");
    if (sides.length === 1) continue;
    if (sides.length !== 2) { unread = true; continue; }
    const def = sides[0].replace(/\s+/g, "").match(/^([a-zA-Z])\(([a-zA-Z])\)$/);
    if (def) {
      const body = latexToExpr(sides[1]);
      if (!body || functions[def[1]]) unread = true;
      else functions[def[1]] = { variable: def[2], body };
    } else raw.push([sides[0], sides[1]]);
  }
  const equations: Equation[] = [];
  for (const [l, r] of raw) {
    const L = latexToExpr(l), R = latexToExpr(r);
    const eL = L && expandCalls(L, functions), eR = R && expandCalls(R, functions);
    if (eL && eR) equations.push({ L: eL, R: eR }); else unread = true;
  }
  return { equations, functions, unread };
}

export function extractEquations(text: string): Equation[] { return readStatements(text).equations; }

function optionText(item: Item, letter: string): string {
  return item.format === "MC" ? item.options?.[letter as "A"] ?? "" : String(item.key ?? "");
}

// The single number an answer states, e.g. "$-\frac{3}{2}$", "–5" or "0.75".
export function answerNumber(text: string): number | null {
  const expr = latexToExpr(text.replace(/^\s*[a-zA-Z]\s*=\s*/, "").replace(/^\$\s*[a-zA-Z]\s*=\s*/, "$"));
  return expr && !variables(expr).length ? evaluate(expr) : null;
}
function answerPair(text: string): [number, number] | null {
  const m = plainMath(text).replace(/\\left|\\right|[$\s]/g, "").match(/^\((.+),(.+)\)$/);
  const pair = m?.slice(1).map(answerNumber);
  return pair && pair[0] != null && pair[1] != null ? [pair[0], pair[1]] : null;
}

// The sentence that asks the question; earlier sentences only set it up.
export function questionSentence(stem: string): string {
  const parts = stem.split(/(?<=[.?!])\s+(?=[A-Z$])|\n+/).filter((s) => s.trim());
  return [...parts].reverse().find((s) => s.includes("?")) ?? parts[parts.length - 1] ?? "";
}

// "Which expression is equivalent to E?"
function verifyEquivalence(item: Item, stem: string): string | null {
  if (item.format !== "MC") return null;
  const { equations, functions, unread } = readStatements(stem);
  if (equations.length || unread) return null; // A side condition changes what counts as equivalent.
  const asked = questionSentence(stem);
  const spans = spansOf(stem).filter((s) => !/[=<>≤≥≠]|\\(?:ne|le|ge|lt|gt)(?![a-z])/.test(s));
  const given = asked.match(/equivalent to\s*\$([^$]*)\$/i)?.[1]
    ?? (() => { const e = spans.filter((s) => { const x = latexToExpr(s); return x && variables(x).length && !/^[a-zA-Z]$/.test(x); }); return e.length === 1 ? e[0] : null; })();
  const parsed = given && latexToExpr(given);
  const source = parsed && expandCalls(parsed, functions);
  const chosen = latexToExpr(optionText(item, item.key));
  if (!source || !chosen) return null;
  const names = [...new Set([...variables(source), ...variables(chosen)])];
  if (variables(chosen).some((v) => !variables(source).includes(v)) || !names.length) return null;
  const positive = />|\\g[et]|positive|nonnegative/i.test(stem);
  const equal = expressionsEquivalent(source, chosen, names, positive);
  return equal === null ? null : equal ? "" : "the keyed option is not equivalent to the expression in the stem";
}

// "A is equivalent to B, where c is a constant. What is the value of c?"
function verifyConstant(item: Item, stem: string, ask: string): string | null {
  const m = stem.match(/\$([^$=]*)\$\s+is equivalent to\s+(?:the expression\s+)?\$([^$=]*)\$/i);
  const [a, b] = m ? [latexToExpr(m[1]), latexToExpr(m[2])] : [null, null];
  if (!a || !b || !/^[a-zA-Z]$/.test(ask)) return null;
  // Another unknown constant would make this only half the condition.
  if (new Set([...variables(a), ...variables(b)]).size !== 2 || !variables(a + "+" + b).includes(ask)) return null;
  const value = answerNumber(optionText(item, item.key));
  const holds = value == null ? null : identityHolds(a, b, ask, value);
  return holds === null ? null : holds ? "" : `the two expressions are not equivalent when ${ask} is the keyed value`;
}

// What the question asks for, as an expression; null when it isn't a plain "value of ...".
function askedExpression(asked: string, equations: Equation[]): string | null {
  const value = [...asked.matchAll(/\bvalues? (?:of|for)\s+\$([^$]*)\$/gi)].pop()?.[1]
    ?? asked.match(/\bwhat is\s+\$([^$]*)\$\s*\?/i)?.[1];
  if (value) return /[=<>]/.test(value) ? null : latexToExpr(value);
  const names = [...new Set(equations.flatMap((e) => [...variables(e.L), ...variables(e.R)]))];
  return /\b(?:solutions?|roots?|zeros?)\b/i.test(asked) && names.length === 1 ? names[0] : null;
}

// Returns a note if the keyed answer is DEFINITELY wrong, "" if it checks out, or null if
// the stated equations don't settle the question.
export function verifyMathAnswer(item: Item): string | null {
  const stem = item.stem ?? "";
  const asked = questionSentence(stem);
  if (/\bequivalent\b/i.test(asked) && !/\bvalue of\b/i.test(asked)) return verifyEquivalence(item, stem);

  const { equations, functions, unread } = readStatements(stem);
  const text = optionText(item, item.key);

  // An ordered pair must satisfy every stated equation.
  const pair = answerPair(text);
  if (pair) {
    const names = new Set(equations.flatMap((e) => [...variables(e.L), ...variables(e.R)]));
    if (unread || names.size !== 2 || !names.has("x") || !names.has("y") || !/\bsolution|satisf|intersect/i.test(asked)) return null;
    const ok = satisfies({ x: pair[0], y: pair[1] }, equations);
    return ok === null ? null : ok ? "" : "the keyed answer is not a solution of the system in the stem";
  }

  // Counting or comparing solutions, and percent/interpretation wording, need other methods.
  if (/\bhow many\b|\bnumber of\b|\bpercent|%|\bno solution|\binfinitely|\bbest (?:interpretation|estimate)|\bdistinct\b/i.test(asked)) return null;
  const rawAsk = askedExpression(asked, equations);
  if (!rawAsk) return null;
  const constant = verifyConstant(item, stem, rawAsk);
  if (constant !== null) return constant;
  if (/\bequivalent\b|\bno (?:real )?solution|\binfinitely many|\bexactly one\b|\bfactor\b|\bmaximum|\bminimum/i.test(stem)) return null;
  const ask = expandCalls(rawAsk, functions);
  const keyed = answerNumber(text);
  if (!ask || keyed == null) return null;

  const fixed = variables(ask).length ? null : evaluate(ask);
  const values = fixed != null ? [fixed] : equations.length ? solveFor(ask, equations) : null;
  if (!values?.length) return null;
  const setup = `${asked} ${stem}`;
  let accepted = values;
  if (/\bsum of\b/i.test(asked)) accepted = [values.reduce((a, b) => a + b, 0)];
  else if (/\bproduct of\b/i.test(asked)) accepted = [values.reduce((a, b) => a * b, 1)];
  else if (/\b(?:least|smallest|smaller|lesser)\b/i.test(asked)) accepted = [Math.min(...values)];
  else if (/\b(?:greatest|largest|larger|greater)\b/i.test(asked)) accepted = [Math.max(...values)];
  else if (values.length > 1) {
    const bare = /^[a-zA-Z]$/.test(rawAsk) ? rawAsk : null;
    const limit = bare && stem.replace(/\s+/g, "").match(new RegExp(`(?<![a-zA-Z])${bare}(>|<|\\\\gt|\\\\lt)(-?\\d+(?:\\.\\d+)?)`));
    if (limit) accepted = values.filter((v) => /</.test(limit[1]) || limit[1] === "\\lt" ? v < Number(limit[2]) : v > Number(limit[2]));
    else if (/\bpositive\b/i.test(setup)) accepted = values.filter((v) => v > 0);
    else if (/\bnegative\b/i.test(setup)) accepted = values.filter((v) => v < 0);
    else if (!/\b(?:could be|possible|one|a|an)\b/i.test(asked)) return null;
  }
  if (!accepted.length) return null;
  return accepted.some((v) => same(v, keyed)) ? "" : `the stated equations give ${accepted.map((v) => Number(v.toFixed(4))).join(" or ")}, not the keyed ${keyed}`;
}
