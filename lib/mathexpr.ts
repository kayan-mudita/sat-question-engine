// Server-safe expression compiling + intersection finding, shared by the figure renderer
// and the verifier so a graphed "solution" is always a real intersection of the curves.

export function compileExpr(expr: string): ((x: number) => number) | null {
  try {
    const js = expr
      .replace(/\^/g, "**")
      .replace(/\bsqrt\b/g, "Math.sqrt")
      .replace(/\babs\b/g, "Math.abs")
      .replace(/\bsin\b/g, "Math.sin")
      .replace(/\bcos\b/g, "Math.cos")
      .replace(/\btan\b/g, "Math.tan")
      .replace(/\bexp\b/g, "Math.exp")
      .replace(/\blog\b/g, "Math.log")
      .replace(/\bln\b/g, "Math.log")
      .replace(/\bpi\b/gi, "Math.PI")
      .replace(/(?<![A-Za-z0-9_.])e(?![A-Za-z0-9_.])/g, "Math.E");
    // eslint-disable-next-line no-new-func
    const fn = new Function("x", `"use strict"; return (${js});`) as (x: number) => number;
    const probe = fn(1);
    if (typeof probe !== "number") return null;
    return fn;
  } catch {
    return null;
  }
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
        out.push({ x: xr, y: fA(xr) });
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

// Round a value to a clean number if it's within tolerance of one (for display/compare).
export function nearlyEqual(a: number, b: number, tol = 0.02): boolean {
  return Math.abs(a - b) <= Math.max(tol, Math.abs(b) * tol);
}

// Compile an expression over several named variables (for equivalence testing), or null.
export function compileMulti(expr: string, vars: string[]): ((vals: Record<string, number>) => number) | null {
  try {
    const js = expr
      .replace(/\^/g, "**").replace(/\bsqrt\b/g, "Math.sqrt").replace(/\babs\b/g, "Math.abs")
      .replace(/\bsin\b/g, "Math.sin").replace(/\bcos\b/g, "Math.cos").replace(/\btan\b/g, "Math.tan")
      .replace(/\bexp\b/g, "Math.exp").replace(/\blog\b/g, "Math.log").replace(/\bln\b/g, "Math.log")
      .replace(/\bpi\b/gi, "Math.PI").replace(/(?<![A-Za-z0-9_.])e(?![A-Za-z0-9_.])/g, "Math.E");
    // eslint-disable-next-line no-new-func
    const fn = new Function(...vars, `"use strict"; return (${js});`) as (...a: number[]) => number;
    return (vals) => fn(...vars.map((v) => vals[v]));
  } catch {
    return null;
  }
}

// Numerically decide whether two expressions are algebraically equivalent by sampling many
// points. Returns true/false, or null if there isn't enough valid evidence to decide.
export function expressionsEquivalent(a: string, b: string, vars: string[]): boolean | null {
  if (vars.length === 0 || vars.length > 3) return null;
  const fa = compileMulti(a, vars), fb = compileMulti(b, vars);
  if (!fa || !fb) return null;
  // Fixed, irrational-ish sample values (avoid integers → dodge coincidences & singularities).
  const S = [0.37, 1.73, -2.11, 3.29, -0.89, 4.51, 2.63, -3.42, 5.17, 1.19, -1.57, 6.03, 0.71, -4.28, 3.91];
  let valid = 0, agree = 0;
  for (let i = 0; i < S.length; i++) {
    const scope: Record<string, number> = {};
    vars.forEach((v, k) => (scope[v] = S[(i + k * 5) % S.length]));
    let ya: number, yb: number;
    try { ya = fa(scope); yb = fb(scope); } catch { continue; }
    if (!Number.isFinite(ya) || !Number.isFinite(yb)) continue;
    valid++;
    if (Math.abs(ya - yb) <= 1e-6 * (1 + Math.abs(ya))) agree++;
  }
  if (valid < 5) return null; // not enough defined points to be sure
  return agree === valid;
}
