// Deterministic answer verification for text-computable Ratios/Rates/Proportions/Units items.
// Conservative like the other verifiers ("" ok / note wrong / null abstain). Handles the clean,
// unambiguous forms; abstains on direction-sensitive (density-style T/R) and indirect/contextual
// proportions where mapping the known quantity to a ratio term isn't reliable from text.
import type { Item } from "./specpack";
import { nearlyEqual } from "./mathexpr";

function n(s: string): number { return Number(String(s).replace(/[$,]/g, "").trim()); }
function optList(item: Item): { L: string; s: string }[] {
  if (item.format !== "MC" || !item.options) return [];
  return (["A", "B", "C", "D"] as const).filter((L) => item.options![L] != null).map((L) => ({ L, s: item.options![L]! }));
}
function checkNumericKey(item: Item, target: number, stem: string): string | null {
  if (item.format === "SPR") {
    const kv = n(String(item.key));
    return Number.isFinite(kv) ? (nearlyEqual(kv, target) ? "" : `keyed ${kv} ≠ ${r3(target)}`) : null;
  }
  const os = optList(item);
  if (os.length !== 4) return null;
  const vals = os.map((o) => n(o.s));
  if (vals.some((v) => !Number.isFinite(v))) return null;
  let best = 0, bestD = Infinity;
  vals.forEach((v, i) => { const d = Math.abs(v - target); if (d < bestD) { bestD = d; best = i; } });
  const keyIdx = os.findIndex((o) => o.L === item.key);
  if (keyIdx < 0) return null;
  return keyIdx === best && (nearlyEqual(vals[best], target) || /closest|approximately|estimate|about/i.test(stem)) ? "" : `keyed ${vals[keyIdx]} is not ${r3(target)}; closest option is ${os[best].L}`;
}
function r3(x: number): number { return Math.round(x * 1000) / 1000; }
function sing(u: string): string { if (/^feet$/i.test(u)) return "foot"; return u.toLowerCase().replace(/(es|s)$/, ""); }

// "X <A-word> and Y <B-word> ... ratio of <A> to <B>?"  options are "a to b".
function verifyRatioSimplify(item: Item, stem: string): string | null {
  const rm = stem.match(/ratio of\s+([a-z]+)\b[\s\S]*?\bto\s+([a-z]+)\b/i);
  if (!rm) return null;
  const os = optList(item);
  if (os.length !== 4 || !os.every((o) => /^\s*\d+\s*(?:to|:)\s*\d+\s*$/.test(o.s))) return null;
  const wA = rm[1].toLowerCase(), wB = rm[2].toLowerCase();
  const na = stem.match(new RegExp(`(\\d+)\\s+${wA}\\b`, "i"));
  const nb = stem.match(new RegExp(`(\\d+)\\s+${wB}\\b`, "i"));
  if (!na || !nb) return null;
  const target = Number(na[1]) / Number(nb[1]);
  const key = item.options?.[item.key as "A" | "B" | "C" | "D"];
  if (!key) return null;
  const km = key.match(/(\d+)\s*(?:to|:)\s*(\d+)/);
  if (!km) return null;
  return nearlyEqual(Number(km[1]) / Number(km[2]), target) ? "" : `keyed ratio ${km[1]}:${km[2]} ≠ ${na[1]}:${nb[1]}`;
}

// "ratio of A to B is p to q ... <known>=v (or v <known>) ... find the other"
function verifyProportion(item: Item, stemRaw: string): string | null {
  const stem = stemRaw.replace(/\$/g, "");
  const rm = stem.match(/ratio of\s+([a-z]+)\b[\s\S]*?\bto\s+([a-z]+)\b[a-z\s]{0,20}?(?:is|can be estimated to be)\s+(\d+)\s+to\s+(\d+)/i);
  if (!rm) return null;
  const [wA, wB] = [rm[1].toLowerCase(), rm[2].toLowerCase()];
  const p = Number(rm[3]), q = Number(rm[4]);
  if (!(p > 0 && q > 0)) return null;
  const known = (w: string): number | null => {
    const m = stem.match(new RegExp(`(?:${w}\\s*=\\s*|(?:are|is)\\s+|\\b)(\\d+)\\s+${w}\\b`, "i")) || stem.match(new RegExp(`\\b${w}\\s*=\\s*(\\d+)`, "i"));
    return m ? Number(m[1]) : null;
  };
  const kA = known(wA), kB = known(wB);
  if (kA != null && kB == null) return checkNumericKey(item, (kA * q) / p, stem);
  if (kB != null && kA == null) return checkNumericKey(item, (kB * p) / q, stem);
  return null; // both or neither known -> can't tell what's asked; abstain
}

// "... how many <noun> per <unit>?"  with counts "X <noun>" and "Y <unit>"  -> X / Y
function verifyUnitRate(item: Item, stem: string): string | null {
  const ask = stem.match(/how many\s+([a-z]+)\b[\s\S]*?\bper\s+([a-z]+)/i);
  if (!ask) return null;
  const noun = ask[1].toLowerCase(), unit = ask[2].toLowerCase();
  const xm = stem.match(new RegExp(`([\\d,]+(?:\\.\\d+)?)\\s+${noun}\\b`, "i"));
  const ym = stem.match(new RegExp(`([\\d,]+(?:\\.\\d+)?)\\s+${unit}s?\\b`, "i"));
  if (!xm || !ym) return null;
  const X = n(xm[1]), Y = n(ym[1]);
  if (!(Y > 0)) return null;
  return checkNumericKey(item, X / Y, stem);
}

// "<val> <unitA/B> ... in <askedUnit>? (1 <unitA> = k <unitB>)"
function verifyUnitConversion(item: Item, stem: string): string | null {
  const fm = stem.match(/\(?\s*1\s+([a-z]+)\s*=\s*([\d,]+(?:\.\d+)?)\s+([a-z]+)\s*\)?/i);
  // Only a bare conversion: a rate ("2.5 ounces for each muffin") needs another step first.
  if (!fm || /\b(?:per|each|every|rate|total)\b/i.test(stem)) return null;
  const uA = sing(fm[1]), k = n(fm[2]), uB = sing(fm[3]);
  const askM = stem.match(/how many\s+([a-z]+)|in\s+([a-z]+)\s*\?/i);
  if (!askM) return null;
  const asked = sing(askM[1] || askM[2]);
  // The given quantity: a "<val> <unit>" whose unit is the OTHER one.
  const giv = [...stem.replace(fm[0], " ").matchAll(/([\d,]+(?:\.\d+)?)\s+([a-z]+)\b/gi)]
    .map((m) => ({ v: n(m[1]), u: sing(m[2]) }))
    .find((g) => (g.u === uA || g.u === uB));
  if (!giv || !(k > 0)) return null;
  let target: number | null = null;
  if (asked === uA && giv.u === uB) target = giv.v / k;      // yards from inches, 1 yd = 36 in
  else if (asked === uB && giv.u === uA) target = giv.v * k; // grams from kg, 1 kg = 1000 g
  if (target == null) return null;
  return checkNumericKey(item, target, stem);
}

export function verifyRatioAnswer(item: Item): string | null {
  const stem = item.stem ?? "";
  for (const f of [verifyRatioSimplify, verifyProportion, verifyUnitRate, verifyUnitConversion]) {
    const r = f(item, stem);
    if (r !== null) return r;
  }
  return null;
}
