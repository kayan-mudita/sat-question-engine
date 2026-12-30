// Deterministic answer verification for One-Variable Data items whose data set is written
// INLINE as a list (e.g. "2, 9, 14, 23, 32"). Handles mean/median/range/mode, solving for a
// missing value under an equal-means condition, and comparing the means of two lists.
// Conservative ("" ok / note wrong / null abstain); abstains when the data lives in a
// table/box plot/dot plot/histogram (a figure the parser can't read).
import type { Item } from "./specpack";
import { nearlyEqual } from "./mathexpr";
import { questionSentence } from "./mathverify";

function toNum(s: string): number { return Number(s.replace(/,/g, "")); }

// Extract inline numeric lists (runs of >=3 comma-separated numbers; one entry may be "x").
function parseLists(stem: string): { nums: number[]; hasX: boolean }[] {
  const out: { nums: number[]; hasX: boolean }[] = [];
  // "4, 7 and 10" and "4, 7, and 10" both end the list with their last value.
  const clean = stem.replace(/\$/g, "").replace(/(\d|\bx\b)(?:\s*,)?\s+and\s+(?=-?\d|x\b)/gi, "$1, ");
  // Data-list values are plain (comma is the list separator, not a thousands separator).
  for (const m of clean.matchAll(/(?:-?\d+(?:\.\d+)?|x)(?:\s*,\s*(?:-?\d+(?:\.\d+)?|x)){2,}/gi)) {
    const toks = m[0].split(/\s*,\s*/).map((t) => t.trim());
    const hasX = toks.some((t) => /^x$/i.test(t));
    const nums = toks.filter((t) => !/^x$/i.test(t)).map(toNum);
    if (nums.every((v) => Number.isFinite(v)) && nums.length >= 2) out.push({ nums, hasX });
  }
  return out;
}

function mean(a: number[]): number { return a.reduce((s, v) => s + v, 0) / a.length; }
function median(a: number[]): number {
  const s = [...a].sort((x, y) => x - y); const n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}
function mode(a: number[]): number | null {
  const f: Record<number, number> = {}; a.forEach((v) => (f[v] = (f[v] || 0) + 1));
  const entries = Object.entries(f).sort((x, y) => y[1] - x[1]);
  if (entries.length && (entries.length === 1 || entries[0][1] > entries[1][1])) return Number(entries[0][0]);
  return null;
}

function checkNumeric(item: Item, target: number): string | null {
  if (item.format === "SPR") {
    const kv = toNum(String(item.key).trim());
    return Number.isFinite(kv) ? (nearlyEqual(kv, target) ? "" : `keyed ${kv} ≠ ${target}`) : null;
  }
  const os = (["A", "B", "C", "D"] as const).filter((L) => item.options?.[L] != null);
  if (os.length !== 4) return null;
  const vals = os.map((L) => { const t = String(item.options![L]).replace(/[$\s]/g, ""); return /^-?[\d,]*\.?\d+$/.test(t) ? toNum(t) : NaN; });
  if (vals.some((v) => !Number.isFinite(v))) return null;
  let best = 0, bestD = Infinity;
  vals.forEach((v, i) => { const d = Math.abs(v - target); if (d < bestD) { bestD = d; best = i; } });
  const keyIdx = os.indexOf(item.key as "A");
  if (keyIdx < 0) return null;
  return keyIdx === best && nearlyEqual(vals[best], target) ? "" : `keyed ${vals[keyIdx]} is not ${Math.round(target * 1000) / 1000}; closest option is ${os[best]}`;
}

export function verifyStatsAnswer(item: Item): string | null {
  const stem = item.stem ?? "";
  // Data-in-a-figure -> abstain (we can't read the figure's values reliably).
  if (/\btable\b|box\s*plot|dot\s*plot|histogram|\bgraph\b|shown (?:above|below)|frequency/i.test(stem)) return null;
  const lists = parseLists(stem);
  if (!lists.length) return null;

  // compare-means: two complete lists + options are comparison statements.
  if (lists.length >= 2 && !lists.some((l) => l.hasX) && /compare|greater|less|each (?:data set|list)/i.test(stem) && item.format === "MC") {
    const [a, b] = lists;
    if (a.nums.length < 2 || b.nums.length < 2) return null;
    const mA = mean(a.nums), mB = mean(b.nums);
    const key = String(item.options?.[item.key as "A" | "B" | "C" | "D"] ?? "");
    if (/less than/i.test(key)) return mA < mB && !nearlyEqual(mA, mB) ? "" : `keyed 'A less than B' but mean A=${mA}, mean B=${mB}`;
    if (/greater than/i.test(key)) return mA > mB && !nearlyEqual(mA, mB) ? "" : `keyed 'A greater than B' but mean A=${mA}, mean B=${mB}`;
    const em = key.match(/each.*?\bis\b\s*(-?\d+(?:\.\d+)?)/i);
    if (em) { const v = Number(em[1]); return nearlyEqual(mA, mB) && nearlyEqual(mA, v) ? "" : `keyed 'each is ${v}' but means are ${mA} and ${mB}`; }
    return null;
  }

  // mean-solve-for-missing: two lists, one with x, equal-means condition.
  if (lists.length >= 2 && /mean|average/i.test(stem) && /\bx\b/i.test(stem)) {
    const complete = lists.find((l) => !l.hasX);
    const withX = lists.find((l) => l.hasX);
    if (complete && withX && /equal|same/i.test(stem)) {
      const targetMean = mean(complete.nums);
      const nB = withX.nums.length + 1;
      const x = targetMean * nB - withX.nums.reduce((s, v) => s + v, 0);
      return checkNumeric(item, x);
    }
    return null;
  }

  // single-list statistic.
  const single = lists.find((l) => !l.hasX);
  if (!single || single.nums.length < 3) return null;
  // The statistic must be what is asked for, not a step ("based on the mean, which range ...").
  const question = questionSentence(stem);
  const asks = (name: string) => new RegExp(`\\b(?:what|which)\\b[^?]*?\\b(?:is|was|are)\\s+(?:closest to\\s+)?(?:the\\s+)?(?:\\w+\\s+)?(?:${name})\\b`, "i").test(question);
  if (lists.length !== 1 || /\b(?:added|removed|replaced|changed|new|estimate|based on|greater|less|difference|largest|smallest)\b/i.test(question)) return null;
  const asksMean = asks("mean|average"), asksMedian = asks("median"), asksRange = asks("range"), asksMode = asks("mode");
  const asked = [asksMean, asksMedian, asksRange, asksMode].filter(Boolean).length;
  if (asked !== 1) return null; // ambiguous or none -> abstain
  let target: number | null = null;
  if (asksMean) target = mean(single.nums);
  else if (asksMedian) target = median(single.nums);
  else if (asksRange) target = Math.max(...single.nums) - Math.min(...single.nums);
  else if (asksMode) target = mode(single.nums);
  if (target == null) return null;
  return checkNumeric(item, target);
}
