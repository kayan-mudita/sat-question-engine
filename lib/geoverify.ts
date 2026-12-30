// Deterministic answer verification for text-computable Geometry & Trigonometry items —
// the "numeric answers from a figure" cases still abstain (need the diagram), but a large
// share of Circles and Right-Triangle items are fully determined by the stem text:
//   - circle: radius/center from an equation, or the equation from center+radius / center+point
//   - right triangle: Pythagorean (legs->hyp, hyp/diagonal+leg->leg)
//   - angle: degree<->radian conversion
// Same conservative contract as verifyMathAnswer ("" ok / note wrong / null abstain).
import type { Item } from "./specpack";
import { compileExpr, nearlyEqual } from "./mathexpr";
import { latexToExpr, questionSentence } from "./mathverify";

// Numerically evaluate a scalar option like "4\sqrt{74}" or "\frac{\sqrt3}{2}" or "20".
function evalScalar(s: string): number | null {
  let inner = (s.match(/\$([^$]*)\$/)?.[1] ?? s).replace(/(\d),(\d)/g, "$1$2"); // 1,184 -> 1184
  // Drop unit labels so "8\text{ cm}^2" or "8 cm^2" evaluates to 8.
  inner = inner.replace(/\\text\{[^}]*\}\s*\^?\s*\{?\d*\}?/g, "").replace(/\b(?:cm|mm|km|in|inch(?:es)?|ft|feet|yd|units?)\b\s*\^?\s*\d?/gi, "").trim();
  const e = latexToExpr(inner);
  if (!e) return null;
  const f = compileExpr(e);
  if (!f) return null;
  try { const v = f(0); return Number.isFinite(v) ? v : null; } catch { return null; }
}

function opts(item: Item): { L: string; s: string }[] {
  if (item.format !== "MC" || !item.options) return [];
  return (["A", "B", "C", "D"] as const).filter((L) => item.options![L] != null).map((L) => ({ L, s: item.options![L]! }));
}
function keyStr(item: Item): string | null {
  if (item.format !== "MC") return null;
  return item.options?.[item.key as "A" | "B" | "C" | "D"] ?? null;
}

// Parse a circle standard form "(x±h)^2+(y±k)^2=C" -> center (cx,cy) and c=r^2.
function parseStandard(raw: string): { cx: number; cy: number; c: number } | null {
  const s = raw.replace(/\$/g, "").replace(/\s+/g, "");
  const m = s.match(/\(x([+-])(\d+(?:\.\d+)?)\)\^?\{?2\}?\+\(y([+-])(\d+(?:\.\d+)?)\)\^?\{?2\}?=(\d+(?:\.\d+)?)(?![\w^\\(])/);
  if (!m) return null;
  const cx = m[1] === "-" ? Number(m[2]) : -Number(m[2]); // (x-h) => center h
  const cy = m[3] === "-" ? Number(m[4]) : -Number(m[4]);
  return { cx, cy, c: Number(m[5]) };
}

// Parse a circle general form "A x^2+Bx+A y^2+Cy=D" -> center (-B/2A,-C/2A).
function parseGeneral(raw: string): { cx: number; cy: number } | null {
  const s = raw.replace(/\$/g, "").replace(/\s+/g, "");
  if (!/x\^?\{?2\}?/.test(s) || !/y\^?\{?2\}?/.test(s)) return null;
  // Leading coefficient A on the squared terms (default 1). Must match on x^2 and y^2.
  const ax = s.match(/([+-]?\d*)x\^?\{?2\}?/);
  const ay = s.match(/([+-]?\d*)y\^?\{?2\}?/);
  const coef = (m: RegExpMatchArray | null) => (!m || m[1] === "" || m[1] === "+" ? 1 : m[1] === "-" ? -1 : Number(m[1]));
  const A = coef(ax), Ay = coef(ay);
  if (A !== Ay || A === 0) return null; // not a circle in general form, or unequal coefficients
  const bx = s.match(/([+-]?\d+(?:\.\d+)?)x(?!\^)/); // linear x term
  const cy = s.match(/([+-]?\d+(?:\.\d+)?)y(?!\^)/); // linear y term
  const B = bx ? Number(bx[1]) : 0;
  const C = cy ? Number(cy[1]) : 0;
  if (!bx && !cy) return null;
  return { cx: -B / (2 * A), cy: -C / (2 * A) };
}

function pairFrom(raw: string): [number, number] | null {
  const m = raw.replace(/\s+/g, "").match(/\(?(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)\)?/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

// ---- Circle family -------------------------------------------------------
function verifyCircle(item: Item, stem: string): string | null {
  const asksRadius = /\bradius\b/i.test(stem);
  const asksCenter = /\bcenter\b/i.test(stem) && /coordinates|what (are|is)/i.test(stem);
  const asksEquation = /(equation of the circle|equation represents|represents this circle|an equation of the circle)/i.test(stem);

  // Case: equation given IN the stem (radius or center question).
  const stdInStem = parseStandard(stem);
  const genInStem = parseGeneral(stem);
  if (asksRadius && stdInStem) {
    const key = keyStr(item); if (key == null) return null;
    const kv = evalScalar(key); if (kv == null) return null;
    return nearlyEqual(kv, Math.sqrt(stdInStem.c)) ? "" : `keyed radius ${kv} ≠ √${stdInStem.c} = ${Math.sqrt(stdInStem.c)}`;
  }
  if (asksCenter && (stdInStem || genInStem)) {
    const c = stdInStem ? [stdInStem.cx, stdInStem.cy] : [genInStem!.cx, genInStem!.cy];
    const key = keyStr(item); if (key == null) return null;
    const kp = pairFrom(key); if (!kp) return null;
    return (nearlyEqual(kp[0], c[0]) && nearlyEqual(kp[1], c[1])) ? "" : `keyed center (${kp}) ≠ (${c[0]},${c[1]})`;
  }

  // Case: "which equation" — center (+ radius or a point) given in the stem, options are equations.
  if (asksEquation) {
    const flat = stem.replace(/\$/g, "").replace(/\s+/g, "");
    const cm = flat.match(/center(?:at)?\(?(-?\d+),(-?\d+)\)?/i);
    if (!cm) return null;
    const cx = Number(cm[1]), cy = Number(cm[2]);
    let c: number | null = null;
    const rm = flat.match(/radius(?:of)?(\d+(?:\.\d+)?)(.?)/i);
    if (rm && /[a-zA-Z\\^/]/.test(rm[2]) && !/^(?:and|unit|\.)/i.test(flat.slice(rm.index! + rm[0].length - 1))) return null; // e.g. radius 7k
    if (rm) c = Number(rm[1]) ** 2;
    else {
      const pm = flat.match(/point\(?(-?\d+),(-?\d+)\)?/i);
      if (pm) c = (Number(pm[1]) - cx) ** 2 + (Number(pm[2]) - cy) ** 2;
    }
    if (c == null) return null;
    const key = keyStr(item); if (key == null) return null;
    const p = parseStandard(key); if (!p) return null;
    return (nearlyEqual(p.cx, cx) && nearlyEqual(p.cy, cy) && nearlyEqual(p.c, c)) ? "" : `keyed equation (center (${p.cx},${p.cy}), r²=${p.c}) ≠ expected (center (${cx},${cy}), r²=${c})`;
  }
  return null;
}

// ---- Pythagorean ---------------------------------------------------------
function verifyPythagorean(item: Item, stem: string): string | null {
  const isTriangle = /right triangle|rectangle'?s? (?:diagonal|longer side|shorter side)/i.test(stem);
  if (!isTriangle || /perimeter|isosceles|equilateral|similar|\barea\b|\bangle|degree|°/i.test(stem)) return null;
  // Go by what the question asks for; "the hypotenuse is 41, how long is the other leg?" gives the hypotenuse.
  const asksHyp = /\bhypotenuse\b/i.test(questionSentence(stem)) && !/\bleg\b/i.test(questionSentence(stem));
  const asksLeg = /longer side|shorter side|other leg|missing leg|length of the.*leg/i.test(stem);
  if (!asksHyp && !asksLeg || asksHyp && /hypotenuse[^.?]*?\b(?:is|has|of)\b[^.?]*?\d[^?]*\./i.test(stem)) return null;

  // Collect the numeric side lengths mentioned in the stem (support "5\sqrt{17}").
  const sides: number[] = [];
  for (const m of stem.matchAll(/(\d+(?:\.\d+)?(?:\\sqrt\{?\d+\}?)?|\\sqrt\{?\d+\}?)/g)) {
    const v = evalScalar(m[1]);
    if (v != null && v > 0) sides.push(v);
  }
  if (sides.length < 2) return null;
  let target: number;
  if (asksHyp) {
    // legs are the two sides given; hypotenuse = sqrt(a^2+b^2)
    if (sides.length !== 2) return null;
    target = Math.hypot(sides[0], sides[1]);
  } else {
    // hypotenuse/diagonal is the largest given; the missing leg = sqrt(hyp^2 - leg^2)
    if (sides.length !== 2) return null;
    const [a, b] = sides[0] >= sides[1] ? [sides[0], sides[1]] : [sides[1], sides[0]];
    if (a <= b) return null;
    target = Math.sqrt(a * a - b * b);
  }
  const os = opts(item);
  if (os.length !== 4) return null;
  const vals = os.map((o) => evalScalar(o.s));
  if (vals.some((v) => v == null)) return null;
  const tol = /closest/i.test(stem) ? Math.max(0.15, target * 0.03) : 0.02;
  let best = 0, bestD = Infinity;
  vals.forEach((v, i) => { const d = Math.abs((v as number) - target); if (d < bestD) { bestD = d; best = i; } });
  const keyIdx = os.findIndex((o) => o.L === item.key);
  if (keyIdx < 0) return null;
  if (keyIdx === best && bestD <= tol) return "";
  if (keyIdx === best && /closest|approximately|about/i.test(stem)) return "";
  return `keyed side ${vals[keyIdx]} is not ${Math.round(target * 1000) / 1000} (closest option is ${os[best].L})`;
}

// ---- Degree <-> radian ---------------------------------------------------
function verifyAngleConversion(item: Item, stem: string): string | null {
  // Two angles, or one described relative to another, need a step before the conversion.
  if ((stem.match(/\\pi|π/g) ?? []).length > 1 || /\b(?:greater|less|more|sum|difference|times|twice|half|complement\w*|supplement\w*)\b/i.test(stem)) return null;
  // Only a DIRECT conversion of a single stated angle — not an angle read off a diagram.
  // (e.g. "points P,Q,R lie on the circle ... angles POQ and ROT are each 30° ... radian
  // measure of angle QOR?" is diagram geometry, not a conversion — abstain.)
  if (/\babove\b|\bshown\b|\bfigure\b|lie on the circle|in the xy-plane,/i.test(stem)) return null;
  const DEG = /(\d+(?:\.\d+)?)\s*-?\s*(?:°|degree)/i; // allows "720-degree" and "60°"
  // "N-degree ... a\pi" (SPR: a = N/180) or "N degrees ... in radians" (MC options k*pi).
  const toRad = /(radian)/i.test(stem) && DEG.test(stem);
  const toDeg = /degree/i.test(stem) && /\\?frac\{?\d+.*\}?\\?pi|\\pi|radian/i.test(stem) && /in degrees|measure.*in degrees/i.test(stem);

  if (toRad) {
    const dm = stem.match(DEG);
    if (!dm) return null;
    const deg = Number(dm[1]);
    const coeff = deg / 180; // radians = coeff * pi
    // SPR "a\pi": key is the numeric coefficient.
    if (item.format === "SPR") {
      const kv = Number(String(item.key).trim());
      if (!Number.isFinite(kv)) return null;
      return nearlyEqual(kv, coeff) ? "" : `keyed a=${kv} ≠ ${deg}/180 = ${coeff}`;
    }
    // MC: option like "\frac{1}{3}\pi" or "(1/3)\pi" -> extract pi coefficient.
    const key = keyStr(item); if (key == null) return null;
    const kc = piCoefficient(key);
    if (kc == null) return null;
    return nearlyEqual(kc, coeff) ? "" : `keyed ${kc}π ≠ ${coeff}π (${deg}°)`;
  }

  if (toDeg && /in degrees/i.test(stem)) {
    // "\frac{a}{b}\pi radians ... in degrees" -> degrees = (a/b)*180
    const rc = piCoefficient(stem);
    if (rc == null) return null;
    const target = rc * 180;
    if (item.format === "SPR") {
      const kv = Number(String(item.key).trim());
      if (!Number.isFinite(kv)) return null;
      return nearlyEqual(kv, target) ? "" : `keyed ${kv}° ≠ ${target}°`;
    }
    const key = keyStr(item); if (key == null) return null;
    const kv = evalScalar(key); if (kv == null) return null;
    return nearlyEqual(kv, target) ? "" : `keyed ${kv}° ≠ ${target}°`;
  }
  return null;
}

// Extract the coefficient of pi from a fragment like "\frac{9\pi}{20}", "\frac{1}{3}\pi",
// "(1/3)\pi", "1\pi". Returns the rational coefficient or null.
function piCoefficient(raw: string): number | null {
  const s = raw.replace(/\$/g, "").replace(/\s+/g, "");
  // \frac{A\pi}{B} or \frac{A}{B}\pi
  let m = s.match(/\\?frac\{(\d+(?:\.\d+)?)\\?pi\}\{(\d+(?:\.\d+)?)\}/);
  if (m) return Number(m[1]) / Number(m[2]);
  m = s.match(/\\?frac\{(\d+(?:\.\d+)?)\}\{(\d+(?:\.\d+)?)\}\\?pi/);
  if (m) return Number(m[1]) / Number(m[2]);
  m = s.match(/\((\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)\)\\?pi/);
  if (m) return Number(m[1]) / Number(m[2]);
  m = s.match(/(\d+(?:\.\d+)?)\\?pi(?!\w)/);
  if (m) return Number(m[1]);
  return null;
}

// ---- Mensuration: square/rectangle area & perimeter, triangle & similar-triangle perimeter,
// all when the measurements are stated in the TEXT (figure-only dimensions abstain). ----
function checkClosest(item: Item, target: number): string | null {
  if (item.format === "SPR") {
    const kv = evalScalar(String(item.key));
    return kv != null ? (nearlyEqual(kv, target) ? "" : `keyed ${kv} ≠ ${target}`) : null;
  }
  const os = opts(item);
  if (os.length !== 4) return null;
  const vals = os.map((o) => evalScalar(o.s));
  if (vals.some((v) => v == null)) return null;
  let best = 0, bestD = Infinity;
  vals.forEach((v, i) => { const d = Math.abs((v as number) - target); if (d < bestD) { bestD = d; best = i; } });
  const keyIdx = os.findIndex((o) => o.L === item.key);
  if (keyIdx < 0) return null;
  return keyIdx === best && nearlyEqual(vals[best] as number, target) ? "" : `keyed ${vals[keyIdx]} is not ${Math.round(target * 1000) / 1000}; closest option is ${os[best].L}`;
}

function firstNum(re: RegExp, s: string): number | null {
  const m = s.match(re);
  return m ? Number(m[1].replace(/,/g, "")) : null;
}

function verifyMensuration(item: Item, stemRaw: string): string | null {
  const stem = stemRaw.replace(/\$/g, "").replace(/\\text\{[^}]*\}/g, "");
  const asksArea = /\barea\b/i.test(stem);
  const asksPerim = /\bperimeter\b/i.test(stem);
  const asksSide = /side length|length of.*side/i.test(stem);

  // Square.
  if (/\bsquare\b/i.test(stem) && !/square (?:inch|inches|cm|centimeter|feet|foot|meter|unit)/i.test(stem.replace(/square (?:inches|centimeters|feet|meters|units)\b/gi, ""))) {
    const side = firstNum(/side length (?:of (?:a|the|this) square )?is\s+(\d[\d,]*(?:\.\d+)?)/i, stem);
    const area = firstNum(/area (?:of (?:a|the|this) square )?is\s+(\d[\d,]*(?:\.\d+)?)/i, stem);
    if (asksArea && side != null) return checkClosest(item, side * side);
    if (asksSide && area != null) return checkClosest(item, Math.sqrt(area));
  }

  // Rectangle.
  if (/\brectangle\b/i.test(stem) && !/\b(?:longer|shorter|more|less|greater|times|twice|half|than|percent)\b|%/i.test(stem)) {
    const L = firstNum(/length (?:of (?:the|this|a) rectangle )?(?:is |of )?(\d[\d,]*(?:\.\d+)?)/i, stem);
    const W = firstNum(/width (?:of (?:the|this|a) rectangle )?(?:is |of )?(\d[\d,]*(?:\.\d+)?)/i, stem);
    const A = firstNum(/area (?:of (?:the|this|a) rectangle )?is\s+(\d[\d,]*(?:\.\d+)?)/i, stem);
    if (asksArea && L != null && W != null) return checkClosest(item, L * W);
    if (asksPerim && L != null && W != null) return checkClosest(item, 2 * (L + W));
    const asks = stem.match(/what is the\s+(width|length)/i)?.[1]?.toLowerCase();
    if (asks === "width" && A != null && L != null) return checkClosest(item, A / L);
    if (asks === "length" && A != null && W != null) return checkClosest(item, A / W);
  }

  // Triangle perimeter: missing side = P - (given sides).
  if (/\btriangle\b/i.test(stem) && !/similar triangle/i.test(stem) && /perimeter of\s+(\d[\d,]*)/i.test(stem)) {
    const P = firstNum(/perimeter of\s+(\d[\d,]*(?:\.\d+)?)/i, stem);
    // sides stated as "x = 9", "y = 7", etc.
    const sides = [...stem.matchAll(/\b[a-z]\s*=\s*(\d+(?:\.\d+)?)/gi)].map((m) => Number(m[1]));
    if (P != null && sides.length === 2) return checkClosest(item, P - sides[0] - sides[1]);
  }

  // Similar triangles: perimeter scales by the linear ratio (e.g. DE = 2 AB).
  if (/similar triangle/i.test(stem) && asksPerim) {
    const scale = stem.match(/[A-Z]{2}\s*=\s*(\d+(?:\.\d+)?)\s*[A-Z]{2}/);
    const P = firstNum(/perimeter of triangle [A-Z]+ is\s+(\d[\d,]*(?:\.\d+)?)/i, stem);
    if (scale && P != null) return checkClosest(item, P * Number(scale[1]));
  }
  return null;
}

export function verifyGeoAnswer(item: Item): string | null {
  const stem = item.stem ?? "";
  const c = verifyCircle(item, stem);
  if (c !== null) return c;
  const p = verifyPythagorean(item, stem);
  if (p !== null) return p;
  const a = verifyAngleConversion(item, stem);
  if (a !== null) return a;
  const m = verifyMensuration(item, stem);
  if (m !== null) return m;
  const t = verifyTriangleAngleSum(item, stem);
  if (t !== null) return t;
  return null;
}

// "measure of angle X is A° and angle Y is B° ... measure of angle Z?" -> 180 - A - B.
function verifyTriangleAngleSum(item: Item, stemRaw: string): string | null {
  const stem = stemRaw.replace(/\$/g, "");
  if (!/triangle|\\?angle|∠/i.test(stem)) return null;
  if (!/measure of\s*(?:\\?angle|∠)/i.test(stem)) return null;
  const given = [...stem.matchAll(/(?:\\?angle|∠)\s*[A-Z]+\s*(?:is|has a measure of|=)\s*(\d+(?:\.\d+)?)\s*(?:°|degree)?/gi)].map((mm) => Number(mm[1]));
  // Need exactly two given interior angles and a question asking for a (third) angle measure.
  if (given.length !== 2) return null;
  if (!/what is the measure of/i.test(stem)) return null;
  // Two triangles need their angles matched up first.
  if (/\bsimilar\b|\bcongruent\b|\btriangles\b/i.test(stem) || new Set(stem.match(/triangle\s+[A-Z]{3}/g) ?? []).size > 1) return null;
  const target = 180 - given[0] - given[1];
  if (target <= 0 || target >= 180) return null;
  const os = opts(item);
  if (os.length !== 4) return null;
  const vals = os.map((o) => { const mm = o.s.match(/-?\d+(?:\.\d+)?/); return mm ? Number(mm[0]) : null; });
  if (vals.some((v) => v == null)) return null;
  const keyIdx = os.findIndex((o) => o.L === item.key);
  if (keyIdx < 0) return null;
  return nearlyEqual(vals[keyIdx] as number, target) ? "" : `keyed ${vals[keyIdx]}° ≠ 180−${given[0]}−${given[1]} = ${target}°`;
}
