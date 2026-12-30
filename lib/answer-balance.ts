// Counters the LLM's strong bias toward placing the correct answer in option A/B.
// After generation we shuffle which letter holds the key (and remap options, figures,
// and QA archetypes to match). Purely numeric answer sets are left in their sorted
// order — the SAT presents numeric choices in order and the verifier enforces it — but
// their key position already varies naturally, so the bias lives in the text options.
import { latexToExpr } from "./mathverify";
import { evaluate } from "./solve";
import type { Item } from "./specpack";
import type { FigureSpec } from "./figure-spec";

const LETTERS = ["A", "B", "C", "D"] as const;
type Letter = (typeof LETTERS)[number];

function looksNumeric(v: string): boolean {
  const t = v.replace(/^\$/, "").replace(/,/g, "").replace(/%$/, "").trim();
  return /^-?\d+(\.\d+)?$/.test(t) || /^-?\d+\/\d+$/.test(t);
}

// The value of a choice such as $\frac{3}{4}$, $5\sqrt{2}$ or $6\pi$, or null if it isn't a number.
function numberValue(v: string): number | null {
  const expr = latexToExpr(v.replace(/\\?[$%]|°|\^\s*\\circ/g, "").trim());
  return expr ? evaluate(expr) : null;
}
const LABEL = /^(Table|Graph|Figure|Scatterplot) [A-D]$/;

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function randomizeAnswerKey(item: Item): Item {
  if (item.format !== "MC" || !item.options) return item;
  const opts = item.options as Record<Letter, string | undefined>;
  const present = LETTERS.filter((l) => opts[l] != null && String(opts[l]).trim() !== "");
  if (present.length < 2 || !present.includes(item.key as Letter)) return item;

  const figs = item.optionFigures as Record<Letter, FigureSpec | undefined> | undefined;
  const hasFigs = !!figs && present.some((l) => figs[l]);
  // Keep numeric answer sets sorted (SAT convention + monotone verify check).
  if (!hasFigs && present.every((l) => looksNumeric(String(opts[l])))) return item;

  const contents = present.map((l) => ({ from: l, text: opts[l], fig: figs?.[l], isKey: l === item.key }));
  // Real numeric choices run in order, also with fractions, roots or pi (26 of 27 sets measured).
  const values = hasFigs ? [] : contents.map((c) => numberValue(String(c.text)));
  const sortable = values.length === 4 && values.every((v) => v !== null) && new Set(values).size === 4;
  const shuffled = sortable ? contents.map((c, i) => ({ c, v: values[i]! })).sort((a, b) => a.v - b.v).map((x) => x.c) : shuffle(contents);

  const newOptions: Record<string, string | undefined> = { ...opts };
  const newFigs: Record<string, FigureSpec> = {};
  const remap = new Map<Letter, Letter>();
  let newKey: string = item.key;

  shuffled.forEach((c, i) => {
    const to = present[i];
    newOptions[to] = hasFigs && LABEL.test(String(c.text)) ? String(c.text).replace(/[A-D]$/, to) : c.text;
    if (c.fig) newFigs[to] = c.fig;
    remap.set(c.from, to);
    if (c.isKey) newKey = to;
  });

  // Move each option's QA archetype label to follow its new letter.
  let newQa = item.qa;
  if (item.qa?.distractor_archetypes) {
    const da = item.qa.distractor_archetypes;
    const remapped: Record<string, string> = {};
    for (const l of present) {
      const to = remap.get(l);
      if (to && da[l] != null) remapped[to] = da[l];
    }
    newQa = { ...item.qa, distractor_archetypes: remapped };
  }
  const wrong = newQa?.compute?.wrong;
  if (wrong && typeof wrong === "object") {
    newQa = { ...newQa, compute: { ...newQa!.compute, wrong: Object.fromEntries(Object.entries(wrong).map(([l, w]) => [remap.get(l as Letter) ?? l, w])) } };
  }

  return {
    ...item,
    options: newOptions as Item["options"],
    optionFigures: hasFigs ? (newFigs as Item["optionFigures"]) : item.optionFigures,
    key: newKey,
    qa: newQa,
  };
}
