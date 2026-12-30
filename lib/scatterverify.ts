// Recomputes scatterplot answers (residuals and line-of-best-fit reads) from the FigureSpec.
// Same contract as the other verifiers: "" = confirmed, a note = definitely wrong, null = abstain.
// A note drops the question, so anything ambiguous must abstain.
import type { Item } from "./specpack";
import type { DataPlot } from "./figure-spec";

const LETTERS = ["A", "B", "C", "D"] as const;
type Letter = (typeof LETTERS)[number];

// Plain numbers and simple fractions, tolerating "$42$", "$-\$3{,}000$" and "25%".
function optionNumber(value: unknown): number | null {
  if (value == null) return null;
  const text = String(value).replace(/−/g, "-").replace(/[$\\{},\s]/g, "").replace(/%$/, "");
  if (/^-?\d+(?:\.\d+)?$/.test(text)) return parseFloat(text);
  const fraction = text.match(/^(-?\d+)\/(\d+)$/);
  return fraction && Number(fraction[2]) !== 0 ? Number(fraction[1]) / Number(fraction[2]) : null;
}

// `exact` is true only when the figure states the line; a least-squares line is an estimate
// of what the question intends, so it may contradict a key but never confirm one.
function bestFit(fig: DataPlot, x: number): { y: number; exact: boolean } | null {
  const fit = fig.bestFit;
  if (!fit) return null;
  if (typeof fit === "object") {
    if (fit.type === "curve") return null;
    if (fit.anchors?.length === 2) {
      const [[x1, y1], [x2, y2]] = fit.anchors;
      return x1 === x2 ? null : { y: y1 + ((y2 - y1) / (x2 - x1)) * (x - x1), exact: true };
    }
    if (fit.expr) return null; // A stated equation we don't parse is not ours to second-guess.
  }
  const points = fig.points ?? [];
  const n = points.length;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  const spread = points.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  if (n < 3 || spread < 1e-9) return null;
  const slope = points.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) / spread;
  return { y: my + slope * (x - mx), exact: false };
}

// The one data point the question names by x-value, or null if that isn't clear-cut.
function queriedPoint(stem: string, points: { x: number; y: number }[]) {
  const text = stem.replace(/−/g, "-").replace(/[$\\{}]/g, "");
  const explicit = [...text.matchAll(/\bx\s*=\s*(-?\d+(?:\.\d+)?)/gi)].map((m) => Number(m[1]));
  // Coefficients in "y = 2x + 3" are not x-values.
  const prose = text.replace(/\b(?:y|[a-z]\([a-z]\))\s*=\s*[-+\d.\sx*/()]+/gi, " ");
  const numbers = explicit.length ? explicit : (prose.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const candidates = [...new Set(numbers)].filter((n) =>
    (explicit.length || n !== points.length) && points.some((p) => Math.abs(p.x - n) < 1e-9));
  if (candidates.length !== 1) return null;
  const matches = points.filter((p) => Math.abs(p.x - candidates[0]) < 1e-9);
  return matches.length === 1 ? matches[0] : null;
}

function judge(computed: number, exact: boolean, item: Item, label: string): string | null {
  const key = item.key as Letter;
  if (!item.options || !LETTERS.includes(key)) return null;
  const values = LETTERS.map((letter) => optionNumber(item.options?.[letter]));
  if (values.some((v) => v == null)) return null;
  const numbers = values as number[];
  const sorted = [...numbers].sort((a, b) => a - b);
  const spacing = Math.min(...sorted.slice(1).map((v, i) => v - sorted[i]));
  if (spacing <= 0) return null;
  // Tolerances follow the gap between options, so they work at any magnitude.
  const hit = numbers.findIndex((v) => Math.abs(v - computed) <= 0.2 * spacing);
  if (hit < 0) return null;
  if (LETTERS[hit] === key) return exact ? "" : null;
  return `figure check: ${label} is ${Number(computed.toFixed(3))}, which matches ${LETTERS[hit]}, not the keyed ${key}`;
}

export function verifyScatterAnswer(item: Item): string | null {
  const fig = item.figure;
  if (item.format !== "MC" || !fig || fig.kind !== "data_plot" || !["scatter", "line"].includes(fig.type)) return null;
  const points = fig.points ?? [];
  const stem = item.stem ?? "";
  if (points.length < 2) return null;
  // Questions about the line itself, or that go from y back to x, need different arithmetic.
  if (/\b(slope|intercept|equation|rate of|increases?|decreases?|per additional|for (?:each|every))\b/i.test(stem)
    || /\b(?:what|which) (?:is the )?value of x\b|\b(?:at|for) (?:what|which)\b/i.test(stem)) return null;

  const fitted = /best[-\s]?fit|trend line|\bpredict/i.test(stem);
  const residual = /\bresidual\b/i.test(stem);
  const gap = !residual && fitted && /\b(difference|how (?:much|many))\b/i.test(stem) && /\b(actual|observed)\b/i.test(stem);
  const comparison = /\b(difference|how (?:much|many)|greater|less|more|fewer|higher|lower|above|below)\b/i.test(stem);
  const read = !residual && !gap && !comparison && /best[-\s]?fit|trend line/i.test(stem)
    && /\b(predict\w*|estimate\w*|expected)\b/i.test(stem);
  if (!residual && !gap && !read) return null;

  const point = queriedPoint(stem, points);
  const line = point && bestFit(fig, point.x);
  if (!point || !line) return null;
  if (read) return judge(line.y, line.exact, item, `the best-fit value at x = ${point.x}`);
  // A residual is actual minus predicted, sign included; a "difference" is its size.
  const signed = point.y - line.y;
  const value = residual && !/absolute value|magnitude/i.test(stem) ? signed : Math.abs(signed);
  return judge(value, line.exact, item, `the ${residual ? "residual" : "difference"} at x = ${point.x}`);
}
