// Server-safe expression compiling + intersection finding, shared by the figure renderer
// and the verifier so a graphed "solution" is always a real intersection of the curves.

import { parse, type MathNode } from "mathjs";

const functions: Record<string, (n: number) => number> = {
  sqrt: Math.sqrt, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan,
  exp: Math.exp, log: Math.log, ln: Math.log,
};
type Scope = Record<string, number>;
type Evaluator = (scope: Scope) => number;

// Only arithmetic AST nodes are accepted. Never compile/evaluate arbitrary JavaScript,
// assignments, property access, arrays, or user-supplied function names.
function arithmetic(expr: string, variables: string[]): Evaluator | null {
  if (typeof expr !== "string" || expr.length > 2048 || variables.length > 5) return null;
  let count = 0;
  function visit(node: MathNode, depth = 0): Evaluator {
    if (++count > 256 || depth > 32) throw new Error("Expression too complex");
    const n = node as any;
    const child = (v: MathNode) => visit(v, depth + 1);
    if (n.isConstantNode && typeof n.value === "number" && Number.isFinite(n.value)) return () => n.value;
    if (n.isParenthesisNode) return child(n.content);
    if (n.isSymbolNode) {
      if (n.name === "pi" || n.name === "e") return () => n.name === "pi" ? Math.PI : Math.E;
      if (variables.includes(n.name)) return (scope) => scope[n.name];
    }
    if (n.isFunctionNode && Object.prototype.hasOwnProperty.call(functions, n.name) && n.args.length === 1) {
      const arg = child(n.args[0]);
      return (scope) => functions[n.name](arg(scope));
    }
    if (n.isOperatorNode && ["+", "-", "*", "/", "^"].includes(n.op)) {
      const args: Evaluator[] = n.args.map(child);
      if (args.length === 1 && ["+", "-"].includes(n.op)) return (scope) => (n.op === "-" ? -1 : 1) * args[0](scope);
      if (args.length === 2) return (scope) => {
        const a = args[0](scope), b = args[1](scope);
        switch (n.op) {
          case "+": return a + b; case "-": return a - b; case "*": return a * b;
          case "/": return a / b; default: return a ** b;
        }
      };
    }
    throw new Error("Unsupported expression");
  }
  try { return visit(parse(expr)); } catch { return null; }
}

export function compileExpr(expr: string): ((x: number) => number) | null {
  const evaluate = arithmetic(expr, ["x"]);
  return evaluate ? (x) => evaluate({ x }) : null;
}

// Find the x-values where fA(x) = fB(x) on [xMin, xMax] by scanning for sign changes of
// g = fA - fB and bisecting. Returns points {x, y} (y = fA(x)), deduped.
export function findIntersections(
  fA: (x: number) => number,
  fB: (x: number) => number,
  xMin: number,
  xMax: number,
  steps = 400,
): { x: number; y: number }[] {
  const g = (x: number) => fA(x) - fB(x);
  const out: { x: number; y: number }[] = [];
  const step = (xMax - xMin) / steps;
  let prevX = xMin;
  let prevG = g(prevX);
  for (let i = 1; i <= steps; i++) {
    const x = xMin + i * step;
    const gx = g(x);
    if (Number.isFinite(prevG) && Number.isFinite(gx)) {
      if (prevG === 0) out.push({ x: prevX, y: fA(prevX) });
      else if (prevG * gx < 0) {
        // bisect between prevX and x
        let lo = prevX, hi = x, glo = prevG;
        for (let k = 0; k < 60; k++) {
          const mid = (lo + hi) / 2;
          const gm = g(mid);
          if (gm === 0 || hi - lo < 1e-9) { lo = hi = mid; break; }
          if (glo * gm < 0) hi = mid; else { lo = mid; glo = gm; }
        }
        const xr = (lo + hi) / 2;
        // A sign change across a vertical asymptote is not a crossing.
        if (Math.abs(g(xr)) <= Math.max(Math.abs(prevG), Math.abs(gx))) out.push({ x: xr, y: fA(xr) });
      }
    }
    prevX = x; prevG = gx;
  }
  // Dedupe near-identical roots
  const uniq: { x: number; y: number }[] = [];
  for (const p of out) {
    if (!uniq.some((q) => Math.abs(q.x - p.x) < Math.max(1e-4, Math.abs(p.x) * 1e-4))) uniq.push(p);
  }
  return uniq;
}

// Keep absolute and relative tolerances separate: an absolute tolerance must not
// accidentally be multiplied by the magnitude of the answer a second time.
export function nearlyEqual(a: number, b: number, absolute = 1e-7, relative = 1e-12): boolean {
  return Number.isFinite(a) && Number.isFinite(b)
    && Math.abs(a - b) <= Math.max(absolute, Math.abs(b) * relative);
}

export function compileMulti(expr: string, vars: string[]): ((vals: Record<string, number>) => number) | null {
  return arithmetic(expr, vars);
}

// Numerically decide whether two expressions are algebraically equivalent by sampling many
// points. Returns true/false, or null if there isn't enough valid evidence to decide.
export function expressionsEquivalent(a: string, b: string, vars: string[], positive = false): boolean | null {
  if (vars.length === 0 || vars.length > 3) return null;
  const fa = compileMulti(a, vars), fb = compileMulti(b, vars);
  if (!fa || !fb) return null;
  // Fixed, irrational-ish sample values (avoid integers → dodge coincidences & singularities).
  const S = [0.37, 1.73, -2.11, 3.29, -0.89, 4.51, 2.63, -3.42, 5.17, 1.19, -1.57, 6.03, 0.71, -4.28, 3.91];
  let valid = 0, agree = 0;
  for (let i = 0; i < S.length; i++) {
    const scope: Record<string, number> = {};
    vars.forEach((v, k) => (scope[v] = positive ? Math.abs(S[(i + k * 5) % S.length]) + 6 : S[(i + k * 5) % S.length]));
    let ya: number, yb: number;
    try { ya = fa(scope); yb = fb(scope); } catch { continue; }
    if (!Number.isFinite(ya) || !Number.isFinite(yb)) continue;
    valid++;
    if (Math.abs(ya - yb) <= 1e-6 * (1 + Math.abs(ya))) agree++;
  }
  if (valid < 5) return null; // not enough defined points to be sure
  return agree === valid;
}
