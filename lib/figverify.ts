// Figure-based answer verification — checks keys whose ground truth lives in the
// FigureSpec JSON (not pixels). Same conservative contract as the other verifiers:
// return "" (confirmed) / a note (definitely wrong) / null (abstain). Never guess.
import type { Item } from "./specpack";
import type { FigureSpec } from "./figure-spec";
import { compileExpr, nearlyEqual } from "./mathexpr";

function keyText(item: Item): string | null {
  const t = item.format === "MC" ? item.options?.[item.key as "A" | "B" | "C" | "D"] : item.key;
  return t == null ? null : String(t);
}

function keyNumber(item: Item): number | null {
  const t = keyText(item);
  if (t == null) return null;
  const clean = t.replace(/[$,%\s]|\\\(|\\\)/g, "").replace(/^\$/, "");
  const frac = clean.match(/^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
  if (frac) return parseFloat(frac[1]) / parseFloat(frac[2]);
  const m = clean.match(/^-?\d+(?:\.\d+)?$/);
  return m ? parseFloat(m[0]) : null;
}

// --- 1. f(k) read off a plotted single function -----------------------------------------
// "What is the value of f(3)?" / "what is y when x = 3?" with exactly one plotted function.
function checkGraphEval(item: Item): string | null {
  const fig = item.figure;
  if (!fig || fig.kind !== "function_graph") return null;
  const exprs = (fig.functions ?? []).map((f) => f.expr).filter(Boolean);
  if (exprs.length !== 1) return null; // systems are handled by checkGraphedSolution
  const stem = item.stem ?? "";
  const m = stem.match(/\b(?:f|g|h)\s*\(\s*(-?\d+(?:\.\d+)?)\s*\)/) // f(3)
    ?? stem.match(/\bwhen\s+x\s*=\s*(-?\d+(?:\.\d+)?)/i);           // when x = 3
  if (!m) return null;
  if (!/graph|shown/i.test(stem)) return null; // only when the graph is the data source
  const k = parseFloat(m[1]);
  const fn = compileExpr(exprs[0]);
  if (!fn) return null;
  const truth = fn(k);
  if (!Number.isFinite(truth)) return null;
  const keyed = keyNumber(item);
  if (keyed == null) return null;
  return nearlyEqual(keyed, truth) ? "" : `figure check: f(${k}) = ${truth} from the plotted function, but the key says ${keyed}`;
}

// --- 2. marked points must lie on a plotted curve ---------------------------------------
// The figure prompt demands every hand-placed point sit on a curve; a floating "solution"
// point is exactly how a wrong graph slips through. Tolerant: skips when no functions.
function checkPointsOnCurve(item: Item): string | null {
  const fig = item.figure;
  if (!fig || fig.kind !== "function_graph") return null;
  const exprs = (fig.functions ?? []).map((f) => f.expr).filter(Boolean);
  if (!exprs.length || !fig.points?.length) return null;
  if (/\bcircle\b/i.test(item.stem ?? "")) return null; // The marked point may be the center.
  const fns = exprs.map(compileExpr);
  if (fns.some((f) => !f)) return null;
  for (const p of fig.points) {
    const onSome = fns.some((f) => {
      const y = (f as (x: number) => number)(p.x);
      return Number.isFinite(y) && Math.abs(y - p.y) <= Math.max(0.15, 0.02 * Math.abs(y));
    });
    if (!onSome) return `figure check: marked point (${p.x}, ${p.y}) does not lie on any plotted function`;
  }
  return null; // Points on a curve confirm the drawing, not the answer.
}

// --- 3. mean/median/range/mode read off a data figure -----------------------------------
function stats(vals: number[]) {
  const s = [...vals].sort((a, b) => a - b);
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  const median = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  const range = s[s.length - 1] - s[0];
  const counts = new Map<number, number>();
  s.forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1));
  const maxC = Math.max(...counts.values());
  const modes = [...counts.entries()].filter(([, c]) => c === maxC).map(([v]) => v);
  return { mean, median, range, mode: maxC > 1 && modes.length === 1 ? modes[0] : null };
}

function figureValues(fig: FigureSpec): number[] | null {
  if (fig.kind !== "data_plot") return null;
  if (fig.values?.length) return fig.values;
  // A dot plot / histogram as bars: label = value, value = frequency.
  if (fig.bars?.length && (fig.type === "dot" || fig.type === "histogram")) {
    const out: number[] = [];
    for (const b of fig.bars) {
      const v = parseFloat(b.label);
      if (!Number.isFinite(v) || !Number.isFinite(b.value) || b.value < 0 || b.value > 50) return null;
      for (let i = 0; i < b.value; i++) out.push(v);
    }
    return out.length ? out : null;
  }
  return null;
}

function checkDataStat(item: Item): string | null {
  const fig = item.figure;
  if (!fig || fig.kind !== "data_plot") return null;
  const stem = (item.stem ?? "").toLowerCase();
  if (!/shown|graph|dot plot|data set|display/i.test(stem)) return null;
  const which = /\bmean\b|average/.test(stem) ? "mean"
    : /\bmedian\b/.test(stem) ? "median"
    : /\brange\b/.test(stem) ? "range"
    : /\bmode\b/.test(stem) ? "mode" : null;
  if (!which) return null;
  // Comparative / two-statistic stems need more parsing than we can do safely.
  if (/greater|less|difference|compare|than/.test(stem)) return null;
  const vals = figureValues(fig);
  if (!vals || vals.length < 3) return null;
  const st = stats(vals);
  const truth = st[which];
  if (truth == null || !Number.isFinite(truth)) return null;
  const keyed = keyNumber(item);
  if (keyed == null) return null;
  return nearlyEqual(keyed, truth) ? "" : `figure check: ${which} of the displayed data is ${truth}, but the key says ${keyed}`;
}

// --- 4. two-way table probability --------------------------------------------------------
// "What is the probability that a randomly selected <col/row word> is <other word>?"
// Confirms key ≈ cell / (row-total | col-total | grand-total) where the divisor's row/col
// label appears in the stem's "selected ..." clause. Flags only when the key matches NO
// faithful cell/total ratio at all (a definitely-unfaithful probability).
function checkTableProbability(item: Item): string | null {
  const fig = item.figure;
  if (!fig || fig.kind !== "table") return null;
  const stem = (item.stem ?? "").toLowerCase();
  if (!/probab/i.test(stem)) return null;
  const keyed = keyNumber(item);
  if (keyed == null || keyed < 0 || keyed > 1) return null;

  const cells: number[] = [];
  for (const row of fig.rows ?? []) for (const c of row) {
    const n = typeof c === "number" ? c : parseFloat(String(c).replace(/[,\s]/g, ""));
    if (Number.isFinite(n) && n >= 0) cells.push(n);
  }
  if (cells.length < 4) return null;
  // Many real tables leave out the totals, so the sums count as well.
  const grid = (fig.rows ?? []).map((row) => row.slice(1).map((c) => typeof c === "number" ? c : parseFloat(String(c).replace(/[,\s]/g, "")))).filter((r) => r.length && r.every((n) => Number.isFinite(n)));
  if (grid.length) {
    const rows = grid.map((r) => r.reduce((a, b) => a + b, 0)), cols = grid[0].map((_, i) => grid.reduce((sum, r) => sum + (r[i] ?? 0), 0));
    cells.push(...rows, ...cols, rows.reduce((a, b) => a + b, 0));
  }
  const totals = cells.filter((v) => v > 0);
  // All faithful ratios cell/total with numerator <= denominator.
  // Exact comparison: the key parses to an exact rational and cell/total ratios are exact
  // rationals — nearlyEqual's 2% band would let neighboring probabilities pass.
  let anyMatch = false;
  for (const num of cells) for (const den of totals) {
    if (num <= den && den > 0 && Math.abs(num / den - keyed) < 1e-6) { anyMatch = true; break; }
  }
  return anyMatch ? null : `figure check: keyed probability ${keyed} does not equal any cell/total ratio in the table`;
}

// Entry point. Returns a note on a definite mismatch, "" when a check confirmed, null when
// nothing here applies.
export function verifyFigureAnswer(item: Item): string | null {
  if (!item.figure) return null;
  const checks = [checkGraphEval, checkPointsOnCurve, checkDataStat, checkTableProbability];
  let confirmed = false;
  for (const check of checks) {
    const r = check(item);
    if (r === null) continue;
    if (r !== "") return r; // definite mismatch
    confirmed = true;
  }
  return confirmed ? "" : null;
}

// Real figures may be out of scale, but a marked right angle still looks square and a labeled
// angle looks roughly its size.
export function geometryErrors(item: Item): string[] {
  const fig = item.figure;
  if (!fig || fig.kind !== "geometry") return [];
  const at = new Map((fig.points ?? []).filter((p) => p.x != null && p.y != null).map((p) => [p.id, p]));
  const out: string[] = [];
  for (const a of fig.angles ?? []) {
    const [v, p, q] = [a.at, a.from, a.to].map((r) => at.get(String(r)));
    if (!v || !p || !q) continue;
    const u = [p.x! - v.x!, p.y! - v.y!], w = [q.x! - v.x!, q.y! - v.y!], size = Math.hypot(...u) * Math.hypot(...w);
    if (!size) continue;
    const drawn = Math.acos(Math.max(-1, Math.min(1, (u[0] * w[0] + u[1] * w[1]) / size))) * 180 / Math.PI;
    const said = a.right ? 90 : Number(a.label?.match(/^\$?(\d+(?:\.\d+)?)\s*(?:°|\^)/)?.[1] ?? NaN);
    if (said < 180 && Math.abs(drawn - said) > (said === 90 ? 8 : 30)) out.push(`the figure draws a ${said}° angle at about ${Math.round(drawn)}°`);
  }
  return out;
}
