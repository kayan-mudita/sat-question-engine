// Deterministic answer verification for PSDA "Sample Statistics & Margin of Error" items,
// which lib/mathverify.ts can't touch (no $...$ equations to parse). Two checkable families:
//
//  (A) MOE count range: "estimated P%, margin of error Q%, ... which range contains the
//      actual number r?" The correct option is the interval [(P-Q)%*M, (P+Q)%*M]. We do NOT
//      need the population M: a correct two-sided interval must satisfy lo/hi = (P-Q)/(P+Q).
//      That check needs only P, Q (reliably extractable) and the keyed option's two numbers.
//
//  (B) Scale-up point estimate: "sample of N, X had the trait, population M — best estimate?"
//      estimate = X/N * M; the key is the option CLOSEST to it (SAT options are round). Only
//      acts when N, X, M and four bare-number options are all confidently parsed.
//
// Same contract as verifyMathAnswer: "" = confirmed correct, a note = definitely wrong,
// null = abstain (can't verify). Conservative — abstains on any ambiguity.
import type { Item } from "./specpack";

function nums(s: string): number[] {
  return (String(s).replace(/\{,\}/g, "").match(/-?\d[\d,]*(?:\.\d+)?/g) ?? []).map((x) => Number(x.replace(/,/g, "")));
}

function keyOption(item: Item): string | null {
  if (item.format !== "MC") return null;
  return item.options?.[item.key as "A" | "B" | "C" | "D"] ?? null;
}

// Pull the estimate percent P and the margin-of-error percent Q from a stem, or null.
function extractPQ(stem: string): { P: number; Q: number } | null {
  const moe = stem.match(/margin of error (?:of|is|was)?\s*(\d+(?:\.\d+)?)\s*(?:%|percent)/i);
  if (!moe) return null;
  const Q = Number(moe[1]);
  // All percents in the stem; the estimate is the one that isn't the MOE value's occurrence.
  const allPct = [...stem.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|percent)/gi)].map((m) => ({ v: Number(m[1]), i: m.index ?? -1 }));
  const moeIdx = moe.index ?? -1;
  const ests = allPct.filter((p) => Math.abs(p.i - (stem.slice(moeIdx).search(/\d/) + moeIdx)) > 3 && p.i !== -1);
  // Simpler: estimate percents = those whose position differs from the moe match position.
  const candidates = allPct.filter((p) => p.i < moeIdx || p.i > moeIdx + moe[0].length);
  const uniq = [...new Set(candidates.map((c) => c.v))];
  if (uniq.length !== 1) return null; // need exactly one estimate percent
  const P = uniq[0];
  if (!(Q > 0 && P > Q && P < 100)) return null;
  return { P, Q };
}

// (A) MOE count range.
function verifyMoeRange(item: Item, stem: string): string | null {
  // Must be a "which range / most plausible value of the actual number" MOE item.
  if (!/margin of error/i.test(stem)) return null;
  const opts = item.options;
  if (!opts) return null;
  const optVals = ["A", "B", "C", "D"].map((L) => opts[L as "A"]).filter((x): x is string => x != null);
  // Signature: options are inequality ranges (contain < or > and a variable), typical of "actual number r".
  const rangeish = optVals.filter((o) => /[<>]/.test(o)).length;
  if (rangeish < 3) return null;
  const pq = extractPQ(stem);
  if (!pq) return null;
  const { P, Q } = pq;
  const key = keyOption(item);
  if (!key) return null;
  const kn = nums(key);
  const targetRatio = (P - Q) / (P + Q);
  // A correct answer is the two-sided interval [(P-Q)%M, (P+Q)%M]: lo/hi === (P-Q)/(P+Q).
  if (kn.length === 2) {
    const [lo, hi] = kn[0] <= kn[1] ? [kn[0], kn[1]] : [kn[1], kn[0]];
    if (hi <= 0) return null;
    const ratio = lo / hi;
    const ok = Math.abs(ratio - targetRatio) <= 0.01;
    return ok ? "" : `keyed range ${lo}-${hi} is not the ${P}%±${Q}% interval (bounds should be in ratio ${(P - Q)}:${(P + Q)}, i.e. include estimate±MOE, not estimate alone)`;
  }
  // One-sided keyed option (r < X or r > X): wrong for a two-sided plausible-range item IF a
  // correctly-shaped two-sided option exists among the choices. Otherwise abstain.
  const hasTwoSided = optVals.some((o) => nums(o).length === 2);
  if (kn.length === 1 && hasTwoSided) return "keyed answer is a one-sided bound; the plausible range for the actual count is two-sided (estimate±MOE)";
  return null;
}

// (B) Scale-up point estimate (count). Conservative: needs N, X, M and 4 bare-number options.
function verifyScaleUp(item: Item, stem: string): string | null {
  if (!/\b(best estimate|expected|estimate of the number|about how many)\b/i.test(stem)) return null;
  const opts = item.options;
  if (!opts) return null;
  const optVals = ["A", "B", "C", "D"].map((L) => opts[L as "A"]);
  if (optVals.some((o) => o == null)) return null;
  // Options must be (essentially) bare numbers, not sentences.
  const bare = optVals.every((o) => nums(o!).length === 1 && String(o).replace(/[\d,\s.]/g, "").length === 0);
  if (!bare) return null;
  const N = stem.match(/sample of (\d[\d,]*)/i);
  const X = stem.match(/(?:of (?:those|which|whom)[^.,]*?|,\s*)(\d[\d,]*)\s+(?:said|reported|indicated|chose|selected|had|responded|named|preferred|walk|use|support|were)/i)
    || stem.match(/(\d[\d,]*)\s+of (?:the |those )?\d/i);
  // population: "population/company/school/... of M", "total of M", "M <plural noun>" large.
  const M = stem.match(/(?:population|company|school|network|city|town|of)\s+of\s+(\d[\d,]{2,})/i)
    || stem.match(/total of (\d[\d,]{2,})/i)
    || stem.match(/(\d[\d,]{3,})\s+(?:students|employees|residents|people|customers|adults|members|visitors|voters)\b/i);
  if (!N || !X || !M) return null;
  const n = Number(N[1].replace(/,/g, "")), x = Number(X[1].replace(/,/g, "")), m = Number(M[1].replace(/,/g, ""));
  if (!(n > 0 && x >= 0 && x <= n && m > n)) return null;
  const est = (x / n) * m;
  const vals = optVals.map((o) => nums(o!)[0]);
  // Key must be the option closest to the estimate.
  let best = 0, bestD = Infinity;
  vals.forEach((v, i) => { const d = Math.abs(v - est); if (d < bestD) { bestD = d; best = i; } });
  const keyIdx = ["A", "B", "C", "D"].indexOf(item.key);
  if (keyIdx < 0) return null;
  return keyIdx === best ? "" : `keyed value ${vals[keyIdx]} is not the best estimate ${Math.round(est)} (= ${x}/${n} × ${m}); closest option is ${["A","B","C","D"][best]}`;
}

export function verifyStatAnswer(item: Item): string | null {
  const stem = item.stem ?? "";
  const a = verifyMoeRange(item, stem);
  if (a !== null) return a;
  const b = verifyScaleUp(item, stem);
  if (b !== null) return b;
  return null;
}
