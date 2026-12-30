// Solves the equations a question actually states, so a keyed answer can be compared with a
// computed one. The rule throughout: an answer is only judged when the stated equations fix it
// completely. If anything is left over (a figure, an extra condition, a free variable), abstain.
import { compileMulti, expressionsEquivalent } from "./mathexpr";

export interface Equation { L: string; R: string }
export interface FunctionDef { variable: string; body: string }
export interface Statements { equations: Equation[]; functions: Record<string, FunctionDef>; other: string[] }
type Values = Record<string, number>;

const NAMED = ["sqrt", "abs", "sin", "cos", "tan", "log", "ln", "exp", "pi"];
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));

// Typographic minus signs and thousands separators read differently from the digits they mean.
export const plainMath = (s: string) => s.replace(/[−–](?=\s*[\d$\\.a-zA-Z(])/g, "-").replace(/(\d)(?:\{,\}|,(?=\d{3}(?!\d)))/g, "$1");

export function variables(expr: string): string[] {
  const found = new Set<string>();
  for (const [word] of expr.matchAll(/[a-zA-Z]+/g)) if (!NAMED.includes(word)) found.add(word);
  return [...found];
}

const replaceVar = (expr: string, name: string, value: string) =>
  expr.replace(new RegExp(`(?<![a-zA-Z])${name}(?![a-zA-Z])`, "g"), `(${value})`);

// Replace f(3) or f(x+1) with the body of f. Returns null if a call can't be resolved.
export function expandCalls(expr: string, functions: Record<string, FunctionDef>): string | null {
  let out = expr;
  for (let pass = 0; pass < 8; pass++) {
    const names = Object.keys(functions);
    const at = names.length ? out.search(new RegExp(`(?<![a-zA-Z])(?:${names.join("|")})\\*?\\(`)) : -1;
    if (at < 0) break;
    const name = out[at], open = out.indexOf("(", at);
    let depth = 0, close = open;
    for (; close < out.length; close++) { if (out[close] === "(") depth++; else if (out[close] === ")" && --depth === 0) break; }
    if (depth) return null;
    const { variable, body } = functions[name];
    out = `${out.slice(0, at)}(${replaceVar(body, variable, out.slice(open + 1, close))})${out.slice(close + 1)}`;
  }
  // A leftover function name used as a bare symbol means it was never fully understood.
  return variables(out).some((v) => v in functions) ? null : out;
}

export function evaluate(expr: string, values: Values = {}): number | null {
  const names = variables(expr);
  if (names.some((n) => !(n in values))) return null;
  const f = compileMulti(expr, names);
  if (!f) return null;
  const y = f(values);
  return Number.isFinite(y) ? y : null;
}

// Real roots of a one-variable function, or null when the full set can't be guaranteed.
// Lines and parabolas are solved exactly; nothing else is claimed to be complete.
export function exactRoots(f: (x: number) => number): number[] | null {
  const y = [-3, -2, -1, 0, 1, 2, 3].map(f);
  if (!y.every(Number.isFinite)) return null;
  const c = y[3], a = (y[4] + y[2]) / 2 - c, b = (y[4] - y[2]) / 2;
  const poly = (x: number) => a * x * x + b * x + c;
  const scale = Math.max(1, ...y.map(Math.abs));
  if ([-3, -2, 2, 3, 7.3, -11.9, 0.37].some((x) => !Number.isFinite(f(x)) || Math.abs(f(x) - poly(x)) > 1e-8 * Math.max(scale, Math.abs(poly(x))))) return null;
  if (Math.abs(a) < 1e-10 * scale) return Math.abs(b) < 1e-10 * scale ? null : [-c / b];
  const disc = b * b - 4 * a * c;
  if (Math.abs(disc) <= 1e-9 * Math.max(1, b * b)) return [-b / (2 * a)];
  return disc < 0 ? [] : [(-b - Math.sqrt(disc)) / (2 * a), (-b + Math.sqrt(disc)) / (2 * a)].sort((p, q) => p - q);
}

function linearRow(eq: Equation, names: string[]): number[] | null {
  const f = compileMulti(`(${eq.L})-(${eq.R})`, names);
  if (!f) return null;
  const at = (v: Values) => f({ ...Object.fromEntries(names.map((n) => [n, 0])), ...v });
  const constant = at({});
  const row = names.map((n) => at({ [n]: 1 }) - constant);
  if (![constant, ...row].every(Number.isFinite)) return null;
  for (const seed of [[1.7, -2.3, 3.1, 0.9], [-4.1, 2.9, -1.3, 5.3]]) {
    const point = Object.fromEntries(names.map((n, i) => [n, seed[i % 4] + i]));
    const linear = constant + names.reduce((s, n, i) => s + row[i] * point[n], 0);
    if (!Number.isFinite(f(point)) || Math.abs(f(point) - linear) > 1e-7 * Math.max(1, Math.abs(linear))) return null;
  }
  return [...row, -constant];
}

function reduce(rows: number[][], width: number): number[][] | null {
  const m = rows.map((r) => [...r]);
  let top = 0;
  for (let col = 0; col < width && top < m.length; col++) {
    const pivot = m.slice(top).reduce((best, r, i) => Math.abs(r[col]) > Math.abs(m[best][col]) ? top + i : best, top);
    if (Math.abs(m[pivot][col]) < 1e-9) continue;
    [m[top], m[pivot]] = [m[pivot], m[top]];
    m[top] = m[top].map((v) => v / m[top][col]);
    for (let r = 0; r < m.length; r++) if (r !== top) { const k = m[r][col]; m[r] = m[r].map((v, i) => v - k * m[top][i]); }
    top++;
  }
  const kept = m.filter((r) => r.some((v) => Math.abs(v) > 1e-9));
  return kept.some((r) => r.slice(0, width).every((v) => Math.abs(v) < 1e-9)) ? null : kept; // null: contradictory
}

// Every value `target` can take under the equations, or null if they don't settle it.
export function solveFor(target: string, equations: Equation[]): number[] | null {
  const names = [...new Set([target, ...equations.flatMap((e) => [e.L, e.R])].flatMap(variables))];
  if (!names.length || names.length > 5 || !variables(target).length) return null;

  const rows = equations.map((e) => linearRow(e, names));
  if (rows.every(Boolean)) {
    const basis = reduce(rows as number[][], names.length);
    if (!basis) return null;
    // `target` is settled exactly when its coefficients are a combination of the equations.
    const goal = linearRow({ L: target, R: "0" }, names);
    if (goal) {
      let rest = goal.slice(0, -1), value = -goal[names.length];
      for (const r of basis) {
        const col = r.findIndex((v) => Math.abs(v) > 1e-9), k = rest[col];
        rest = rest.map((v, i) => v - k * r[i]); value += k * r[names.length];
      }
      return rest.every((v) => Math.abs(v) < 1e-7) ? [value] : null;
    }
  }

  // Otherwise substitute isolated variables until one unknown is left.
  let pending = [...equations];
  const isolated: { name: string; expr: string }[] = [];
  for (let pass = 0; pass < 4; pass++) {
    const i = pending.findIndex((e) => [[e.L, e.R], [e.R, e.L]].some(([a, b]) => /^[a-zA-Z]$/.test(a) && !variables(b).includes(a)));
    if (i < 0) break;
    const e = pending[i];
    const [name, expr] = /^[a-zA-Z]$/.test(e.L) && !variables(e.R).includes(e.L) ? [e.L, e.R] : [e.R, e.L];
    isolated.push({ name, expr });
    pending = pending.filter((_, k) => k !== i).map((o) => ({ L: replaceVar(o.L, name, expr), R: replaceVar(o.R, name, expr) }));
  }
  let goal = target;
  for (const { name, expr } of isolated) goal = replaceVar(goal, name, expr);
  const left = [...new Set(pending.flatMap((e) => [...variables(e.L), ...variables(e.R)]))];
  if (!pending.length) { const v = evaluate(goal); return v == null ? null : [v]; }
  if (left.length !== 1 || variables(goal).some((v) => v !== left[0])) return null;
  const difference = pending.map((e) => compileMulti(`(${e.L})-(${e.R})`, left));
  if (difference.some((f) => !f)) return null;
  const roots = exactRoots((x) => difference[0]!({ [left[0]]: x }));
  if (!roots) return null;
  const valid = roots.filter((x) => difference.every((f) => { const y = f!({ [left[0]]: x }); return Number.isFinite(y) && Math.abs(y) < 1e-6; }));
  const values = valid.map((x) => evaluate(goal, { [left[0]]: x }));
  if (values.some((v) => v == null)) return null;
  return (values as number[]).filter((v, i, all) => all.findIndex((o) => near(o, v)) === i);
}

// Does assigning these values make every equation true? null when a variable is unassigned.
export function satisfies(values: Values, equations: Equation[]): boolean | null {
  for (const e of equations) {
    const l = evaluate(e.L, values), r = evaluate(e.R, values);
    if (l == null || r == null) return null;
    if (!near(l, r)) return false;
  }
  return equations.length > 0;
}

// For "A is equivalent to B, what is the constant c?": is the identity true when c has this value?
export function identityHolds(a: string, b: string, constant: string, value: number): boolean | null {
  const [x, y] = [a, b].map((e) => replaceVar(e, constant, String(value)));
  return expressionsEquivalent(x, y, [...new Set([...variables(x), ...variables(y)])]);
}
