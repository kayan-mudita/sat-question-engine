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
import { compileExpr, nearlyEqual } from "./mathexpr";
import { latexToExpr } from "./mathverify";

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
    const ok = nearlyEqual(ratio, targetRatio);
    return ok ? null : `keyed range ${lo}-${hi} is not the ${P}%±${Q}% interval (bounds should be in ratio ${(P - Q)}:${(P + Q)}, i.e. include estimate±MOE, not estimate alone)`;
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

// ---- Percentages ---------------------------------------------------------
const CONV_UNITS = ["second", "minute", "hour", "day", "week", "month", "year", "inch", "foot", "feet", "yard", "mile", "centimeter", "meter", "kilometer", "gram", "kilogram", "ounce", "pound"];

function optScalar(s: string): number | null {
  const inner = (s.match(/\$([^$]*)\$/)?.[1] ?? s).replace(/[$,]/g, "").trim();
  const e = latexToExpr(inner);
  if (!e) return null;
  const f = compileExpr(e);
  if (!f) return null;
  try { const v = f(0); return Number.isFinite(v) ? v : null; } catch { return null; }
}

function verifyPercentage(item: Item, stemRaw: string): string | null {
  if (!/%|\bpercent\b/i.test(stemRaw)) return null;
  // Normalize LaTeX: "$23\%$" -> "23%", strip math/currency "$" so digits sit next to "%".
  const stem = stemRaw.replace(/\\%/g, "%").replace(/\\,/g, "").replace(/\$/g, " ");
  // Figure-dependent (values live in a table/graph) — abstain.
  if (/\btable\b|\bgraph\b|according to the (table|figure|graph|data)|shown (above|below)/i.test(stem)) return null;

  // percent-to-expression: "... is P% of <thing> ... expression ... where <var> is ..."
  if (/expression/i.test(stem) && item.format === "MC") {
    const pm = stem.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)/);
    const vm = stem.match(/where\s+([a-zA-Z])\s+is/);
    const keyOpt = item.options?.[item.key as "A" | "B" | "C" | "D"];
    if (pm && vm && keyOpt) {
      const coeff = Number(pm[1]) / 100;
      const v = vm[1];
      const e = latexToExpr(keyOpt.match(/\$([^$]*)\$/)?.[1] ?? keyOpt);
      if (e) {
        const f = compileExpr(e.replace(new RegExp(`\\b${v}\\b`, "g"), "x"));
        if (f) { try { return nearlyEqual(f(1), coeff) ? "" : `keyed expression ≈ ${f(1)} per unit, not ${coeff} (= ${Number(pm[1])}%)`; } catch { return null; } }
      }
    }
    return null;
  }

  // Numeric percent-of / percent-increase. Only when a number is asked.
  if (!/how many|how much|what is|total (cost|number|amount)|closest to/i.test(stem)) return null;
  // Abstain on cases this simple forward model doesn't cover:
  //  - reverse-percent ("after X% were removed, N remain" -> solve for the original/removed)
  if (/\bremain(?:s|ing|ed)?\b|were (?:removed|added|taken|left)|original (?:number|amount|price|cost|value|quantity)/i.test(stem)) return null;
  //  - successive / compound changes (more than one percent, or sequential-change language)
  const pctCount = new Set([...stem.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|percent)/gi)].map((m) => m[1])).size;
  if (pctCount > 1 || /first (?:month|year|week|day|quarter)|then (?:increased|decreased|raised|lowered|rose|fell)|each (?:month|year|week|day)/i.test(stem)) return null;
  //  - "what percent" items (the answer IS a percent) use change/base, not this model
  const optStrs = (["A", "B", "C", "D"] as const).map((L) => item.options?.[L]).filter((x): x is string => x != null);
  if (optStrs.length === 4 && optStrs.every((o) => /%\s*$|percent\s*$/.test(o.trim()))) return null;
  // Unit-conversion trap: asked unit differs from a unit attached elsewhere — abstain.
  const asked = stem.match(/how (?:many|much)\s+([a-z]+)/i);
  if (asked) {
    const a = asked[1].toLowerCase().replace(/s$/, "");
    if (CONV_UNITS.includes(a) && CONV_UNITS.some((u) => u !== a && new RegExp(`\\b${u}s?\\b`, "i").test(stem))) return null;
  }
  const pctM = stem.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)/);
  if (!pctM) return null;
  const P = Number(pctM[1]);
  const inc = /increase(?:d)? by|sales tax|tax is added|plus a|after (?:a|an).*tax|marked up/i.test(stem);
  const dec = /decrease(?:d)? by|discount|reduced by|marked down|less a/i.test(stem);

  let N: number | null = null;
  const ofM = stem.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s+of\s+\$?([\d,]+(?:\.\d+)?)/i);
  if (ofM) N = Number(ofM[2].replace(/,/g, ""));
  else {
    for (const m of stem.matchAll(/\$?([\d,]+(?:\.\d+)?)\s*(%|percent)?/g)) {
      if (m[2]) continue; // a percent value
      const val = Number(m[1].replace(/,/g, ""));
      if (!Number.isFinite(val) || val === 0) continue;
      if (Number.isInteger(val) && val >= 1900 && val <= 2099) continue; // a year
      N = val; break;
    }
  }
  if (N == null) return null;
  const target = inc ? N * (1 + P / 100) : dec ? N * (1 - P / 100) : (N * P) / 100;

  if (item.format === "SPR") {
    const kv = Number(String(item.key).replace(/[$,]/g, "").trim());
    return Number.isFinite(kv) ? (nearlyEqual(kv, target) ? "" : `keyed ${kv} ≠ ${round3(target)}`) : null;
  }
  const os = (["A", "B", "C", "D"] as const).filter((L) => item.options?.[L] != null);
  if (os.length !== 4) return null;
  const vals = os.map((L) => optScalar(item.options![L]!));
  if (vals.some((v) => v == null)) return null;
  let best = 0, bestD = Infinity;
  vals.forEach((v, i) => { const d = Math.abs((v as number) - target); if (d < bestD) { bestD = d; best = i; } });
  const keyIdx = os.indexOf(item.key as "A");
  if (keyIdx < 0) return null;
  return keyIdx === best && (nearlyEqual(vals[best] as number, target) || /closest|approximately|estimate|about/i.test(stem)) ? "" : `keyed ${vals[keyIdx]} is not ${round3(target)} (= ${P}% ${inc ? "increase of" : dec ? "decrease of" : "of"} ${N}); closest option is ${os[best]}`;
}

function round3(n: number): number { return Math.round(n * 1000) / 1000; }

// ---- Probability ---------------------------------------------------------
function verifyProbability(item: Item, stemRaw: string): string | null {
  if (!/probability/i.test(stemRaw) || item.format !== "MC") return null;
  if (/\btable\b|frequency|shown (?:above|below)|two-way/i.test(stemRaw)) return null; // counts in a figure
  const stem = stemRaw.replace(/\$/g, "");

  // probability-expression: "n X and M Y ... P(X) in terms of n" -> n/(n+M).
  if (/in terms of\s+([a-z])/i.test(stem)) {
    const v = stem.match(/in terms of\s+([a-z])/i)![1];
    // The other (numeric) count M in "<var> ... and M ..." or "M ... and <var> ...".
    const mm = stem.match(new RegExp(`${v}\\s+[a-z][a-z\\s]*?and\\s+(\\d+)`, "i")) || stem.match(new RegExp(`(\\d+)\\s+[a-z][a-z\\s]*?and\\s+${v}\\b`, "i"));
    if (!mm) return null;
    const M = Number(mm[1]);
    const key = item.options?.[item.key as "A" | "B" | "C" | "D"];
    if (!key) return null;
    const e = latexToExpr(key.match(/\$([^$]*)\$/)?.[1] ?? key);
    if (!e) return null;
    const f = compileExpr(e.replace(new RegExp(`\\b${v}\\b`, "g"), "x"));
    if (!f) return null;
    const sample = 5; // P(select the <var>-type) = var/(var+M)
    try { return nearlyEqual(f(sample), sample / (sample + M)) ? "" : `keyed expression ≠ ${v}/(${v}+${M})`; } catch { return null; }
  }

  // basic-probability: favorable K out of total N, both in the text -> K/N.
  let N: number | null = null, K: number | null = null;
  let m = stem.match(/(\d[\d,]*)[^.]*?\b(\d+)\s+of (?:which|them|these|those)\b/i);
  if (m) { N = Number(m[1].replace(/,/g, "")); K = Number(m[2]); }
  else { m = stem.match(/\bof the\s+(\d[\d,]*)[^.]*?\b(\d+)\s+(?:are|were|is|was)\b/i); if (m) { N = Number(m[1].replace(/,/g, "")); K = Number(m[2]); } }
  if (N == null || K == null || N <= 0 || K > N) return null;
  const target = K / N;
  const os = (["A", "B", "C", "D"] as const).filter((L) => item.options?.[L] != null);
  if (os.length !== 4) return null;
  const vals = os.map((L) => optScalar(item.options![L]!));
  if (vals.some((x) => x == null)) return null;
  let best = 0, bestD = Infinity;
  vals.forEach((x, i) => { const d = Math.abs((x as number) - target); if (d < bestD) { bestD = d; best = i; } });
  const keyIdx = os.indexOf(item.key as "A");
  if (keyIdx < 0) return null;
  return keyIdx === best && (nearlyEqual(vals[best] as number, target) || /closest|approximately|estimate|about/i.test(stem)) ? "" : `keyed ${vals[keyIdx]} is not ${round3(target)} (= ${K}/${N}); closest option is ${os[best]}`;
}

export function verifyStatAnswer(item: Item): string | null {
  const stem = item.stem ?? "";
  const prob = verifyProbability(item, stem);
  if (prob !== null) return prob;
  const a = verifyMoeRange(item, stem);
  if (a !== null) return a;
  const b = verifyScaleUp(item, stem);
  if (b !== null) return b;
  const p = verifyPercentage(item, stem);
  if (p !== null) return p;
  return null;
}
