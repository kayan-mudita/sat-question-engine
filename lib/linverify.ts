// Deterministic checks for text-computable Linear Functions / Linear Equations items that
// mathverify doesn't cover: perpendicular/parallel slope, and evaluating a linear model
// y = m x (+ b) at a given x. Conservative ("" ok / note wrong / null abstain).
import type { Item } from "./specpack";
import { compileExpr, nearlyEqual } from "./mathexpr";
import { latexToExpr } from "./mathverify";

function evalOpt(s: string): number | null {
  const inner = (s.match(/\$([^$]*)\$/)?.[1] ?? s).replace(/(\d),(\d)/g, "$1$2");
  const e = latexToExpr(inner);
  if (!e) return null;
  const f = compileExpr(e);
  if (!f) return null;
  try { const v = f(0); return Number.isFinite(v) ? v : null; } catch { return null; }
}

function keyVal(item: Item): number | null {
  const k = item.format === "MC" ? item.options?.[item.key as "A" | "B" | "C" | "D"] : String(item.key);
  return k == null ? null : evalOpt(k);
}

// Slope of a line written "y = m x + b" (m may be an integer or \frac{a}{b}).
function refSlope(stem: string): number | null {
  const s = stem.replace(/\$/g, "").replace(/\s+/g, "");
  let m = s.match(/y=(-?\d+(?:\.\d+)?)x/);
  if (m) return Number(m[1]);
  m = s.match(/y=(-?)\\?frac\{(\d+)\}\{(\d+)\}x/);
  if (m) return (m[1] === "-" ? -1 : 1) * (Number(m[2]) / Number(m[3]));
  m = s.match(/slope of (?:line )?[a-z]+ is\s*(-?\d+(?:\.\d+)?)/i);
  if (m) return Number(m[1]);
  return null;
}

// "which could be" the value/total, given an inclusive range (optionally scaled by a count).
function verifyRangeValue(item: Item, stem: string): string | null {
  if (item.format !== "MC" || !/could be/i.test(stem)) return null;
  let lo: number | null = null, hi: number | null = null;
  const between = stem.replace(/\$/g, "").match(/between\s+(-?[\d.]+)\D+?(-?[\d.]+)[^.]*?inclusive/i);
  if (between) { lo = Number(between[1]); hi = Number(between[2]); }
  else {
    const rng = stem.match(/at least\s+(\d+(?:\.\d+)?)[^.]*?no more than\s+(\d+(?:\.\d+)?)/i);
    const cnt = stem.match(/(\d+)\s+trays|on\s+(\d+)\b|for\s+(\d+)\b/i);
    if (rng && cnt) {
      const n = Number(cnt[1] || cnt[2] || cnt[3]);
      lo = Number(rng[1]) * n; hi = Number(rng[2]) * n;
    }
  }
  if (lo == null || hi == null) return null;
  const os = (["A", "B", "C", "D"] as const).filter((L) => item.options?.[L] != null);
  if (os.length !== 4) return null;
  const vals = os.map((L) => { const m = String(item.options![L]).match(/-?[\d.]+/); return m ? Number(m[0]) : null; });
  if (vals.some((v) => v == null)) return null;
  const inRange = (v: number) => v >= lo! - 1e-9 && v <= hi! + 1e-9;
  const keyIdx = os.indexOf(item.key as "A");
  if (keyIdx < 0) return null;
  // Well-formed items have exactly one option in range; the key must be it.
  const inCount = (vals as number[]).filter(inRange).length;
  if (inCount !== 1) return null; // ambiguous -> abstain
  return inRange(vals[keyIdx] as number) ? "" : `keyed ${vals[keyIdx]} is not within [${lo}, ${hi}]`;
}

export function verifyLinearAnswer(item: Item): string | null {
  const stem = item.stem ?? "";
  const rv = verifyRangeValue(item, stem);
  if (rv !== null) return rv;

  // Perpendicular / parallel slope.
  if (/\bslope\b/i.test(stem) && /perpendicular|parallel/i.test(stem)) {
    const m = refSlope(stem);
    if (m == null || m === 0) return null;
    const target = /perpendicular/i.test(stem) ? -1 / m : m;
    const kv = keyVal(item);
    if (kv == null) return null;
    return nearlyEqual(kv, target) ? "" : `keyed slope ${kv} ≠ ${/perpendicular/i.test(stem) ? `-1/${m}` : m} = ${Math.round(target * 1000) / 1000}`;
  }

  // Linear model evaluation: "y = m x (+ b) ... when x = k / lasted k ... value of y?"
  if (/\bmodels?\b|\bequation\b|\brelationship\b/i.test(stem) && /how many|what is|value of|value|number of/i.test(stem)) {
    const s = stem.replace(/\$/g, "");
    const mm = s.replace(/\s+/g, "").match(/y=(-?\d+(?:\.\d+)?)x(?:([+-]\d+(?:\.\d+)?))?/);
    if (!mm) return null;
    const slope = Number(mm[1]);
    const intercept = mm[2] ? Number(mm[2]) : 0;
    // the x value: "x = k", "lasted k minutes", "k-minute", "for k seconds/minutes/hours"
    const xm = s.match(/\bx\s*=\s*(-?\d+(?:\.\d+)?)/i)
      || s.match(/lasted\s+(\d+(?:\.\d+)?)/i)
      || s.match(/(\d+(?:\.\d+)?)\s*-?\s*(?:minute|second|hour|day|week)/i);
    if (!xm) return null;
    const x = Number(xm[1]);
    const target = slope * x + intercept;
    const kv = item.format === "MC" ? keyVal(item) : Number(String(item.key));
    if (kv == null || !Number.isFinite(kv)) return null;
    // Only act when options are plainly numeric (avoid interpretation items).
    if (item.format === "MC") {
      const os = (["A", "B", "C", "D"] as const).filter((L) => item.options?.[L] != null).map((L) => item.options![L]!);
      if (os.length !== 4 || !os.every((o) => /^\s*\$?-?[\d.,]+\$?\s*$/.test(o))) return null;
      const vals = os.map(evalOpt);
      if (vals.some((v) => v == null)) return null;
      let best = 0, bestD = Infinity;
      vals.forEach((v, i) => { const d = Math.abs((v as number) - target); if (d < bestD) { bestD = d; best = i; } });
      const keyIdx = ["A", "B", "C", "D"].indexOf(item.key);
      return keyIdx === best && (nearlyEqual(vals[best] as number, target) || /closest|approximately|estimate|about/i.test(stem)) ? "" : `keyed ${vals[keyIdx]} is not ${target} (= ${slope}·${x}${intercept ? `+${intercept}` : ""})`;
    }
    return nearlyEqual(kv, target) ? "" : `keyed ${kv} ≠ ${target}`;
  }
  return null;
}
