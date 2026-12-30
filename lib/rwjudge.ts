// Independent LLM judge for Reading & Writing answer-correctness — the one R&W verification
// gap the deterministic checkers can't touch. An R&W item is well-formed only if EXACTLY ONE
// option is defensibly correct and it matches the key. The judge answers BLIND (never shown
// the key, to avoid rubber-stamping), then we compare its independent choice to the key.
//
// Conservative like the deterministic verifiers: "confirmed" / "wrong" / "ambiguous" /
// "abstain". Only "confirmed" lets an item reach students, so an error, a missing key, an unsure
// answer or a checker that is the same model as the writer all keep the item back.
import type { Item } from "./specpack";
import { generateJSON, hasKey, independentChecker, GEN_MODEL, JUDGE_MODEL } from "./anthropic";

const LETTERS = ["A", "B", "C", "D"] as const;
type Letter = (typeof LETTERS)[number];

export interface JudgeVerdict {
  status: "confirmed" | "wrong" | "ambiguous" | "abstain" | "unavailable";
  judgeKey?: string;
  confidence?: number;
  note?: string;
}

interface JudgeVote { best: Letter; alsoDefensible: Letter[]; confidence: number; reason: string; factError: string; }

const CONF_MIN = Number(process.env.SAT_RW_JUDGE_CONF || 0.7);

function buildPrompt(item: Item): { system: string; user: string } {
  const system = [
    `You are a meticulous SAT Reading & Writing answer key validator.`,
    `You will be given a passage, a question, and four options A-D. You are NOT told which option is correct — decide independently.`,
    `Apply strict SAT conventions: a well-formed item has EXACTLY ONE defensible best answer; the other three each fail for a specific, nameable reason (wrong sense, unsupported by the text, too broad/narrow, wrong logical relationship, etc.).`,
    `Answer only from the passage — no outside knowledge. Choose the MOST precise answer, not merely an acceptable one.`,
    `If the options differ only in PUNCTUATION or joining words (a Boundaries / Standard-English item), test each by reading the whole sentence: the correct choice must NOT create a sentence fragment, comma splice, or run-on. An introductory or subordinate clause — one beginning with a word like While, Although, Because, When, If, Since, After — MUST attach to its main clause with a comma; it may never be cut off by a period or semicolon (that leaves a fragment). Use a semicolon or period only BETWEEN TWO INDEPENDENT clauses that could each stand alone; use a colon only after an independent clause; do not put punctuation between a verb/preposition and its object or list.`,
    `Return ONLY a JSON object, no prose:`,
    `{"best":"A"|"B"|"C"|"D", "alsoDefensible":[array of any OTHER letters that are ALSO genuinely defensible as the intended answer — normally empty], "confidence":0.0-1.0, "reason":"<=25 words", "factError":"empty unless the passage states something about a real person, place, work, species, date or study that you are sure is false; then say what, in <=20 words"}`,
  ].join("\n");
  const opts = LETTERS.filter((L) => item.options?.[L] != null).map((L) => `${L}. ${item.options![L]}`).join("\n");
  const user = [
    item.passage ? `PASSAGE${/\[U\]/.test(item.passage) ? " ([U]...[/U] marks underlined text)" : ""}:\n${item.passage}\n` : "",
    item.figure ? `FIGURE DATA: ${JSON.stringify(item.figure)}\n` : "",
    `QUESTION: ${item.stem}`,
    ``,
    `OPTIONS:\n${opts}`,
  ].filter(Boolean).join("\n");
  return { system, user };
}

// Extract the LAST balanced {...} object in the text. The judge is told to return only JSON,
// but on harder (esp. quantitative) items the model often emits chain-of-thought first and the
// JSON verdict last — sometimes with stray braces in the prose. A naive first-{ / last-} slice
// then spans the reasoning and fails to parse. Scanning from the end for a brace-balanced object
// robustly isolates the trailing verdict regardless of any prose (or braces) before it.
export function lastJsonObject(raw: string): string | null {
  const end = raw.lastIndexOf("}");
  if (end === -1) return null;
  let depth = 0;
  for (let i = end; i >= 0; i--) {
    const c = raw[i];
    if (c === "}") depth++;
    else if (c === "{" && --depth === 0) return raw.slice(i, end + 1);
  }
  return null;
}

function parseVote(raw: string): JudgeVote | null {
  const json = lastJsonObject(raw);
  if (!json) return null;
  let obj: any;
  try { obj = JSON.parse(json); } catch { return null; }
  const best = String(obj.best || "").trim().toUpperCase();
  if (!LETTERS.includes(best as Letter)) return null;
  const also = Array.isArray(obj.alsoDefensible)
    ? obj.alsoDefensible.map((x: any) => String(x).trim().toUpperCase()).filter((x: string): x is Letter => LETTERS.includes(x as Letter) && x !== best)
    : [];
  const confidence = typeof obj.confidence === "number" ? Math.max(0, Math.min(1, obj.confidence)) : 0.5;
  return { best: best as Letter, alsoDefensible: [...new Set(also)] as Letter[], confidence, reason: String(obj.reason || "").slice(0, 160), factError: String(obj.factError || "").slice(0, 160) };
}

async function judgeOnce(item: Item, signal?: AbortSignal): Promise<JudgeVote | null> {
  const { system, user } = buildPrompt(item);
  try {
    // Reasoning models spend part of this allowance thinking before the short JSON verdict;
    // too small a limit cuts the verdict off. Pairs with lastJsonObject().
    const raw = await generateJSON(system, user, 6000, JUDGE_MODEL, signal);
    return parseVote(raw);
  } catch {
    return null;
  }
}

// maxVotes: escalate only when the first vote would fail the item (disagree / ambiguous),
// to confirm the defect before dropping. Agreement short-circuits at one call.
export async function judgeRWAnswer(item: Item, maxVotes = 3, signal?: AbortSignal): Promise<JudgeVerdict> {
  if (item.format !== "MC" || !item.options || !item.key || !hasKey()) return { status: "abstain" };
  const key = String(item.key).trim().toUpperCase();
  if (!LETTERS.includes(key as Letter)) return { status: "abstain" };

  if (!independentChecker(GEN_MODEL, JUDGE_MODEL)) return { status: "unavailable", note: "No independent checking model is set" };
  const first = await judgeOnce(item, signal);
  if (!first) return { status: "unavailable" };
  if (first.factError) return { status: "wrong", judgeKey: first.best, confidence: first.confidence, note: `The checker found a factual error: ${first.factError}` };
  const agrees = first.best === key && first.alsoDefensible.length === 0;
  if (agrees && first.confidence >= CONF_MIN) return { status: "confirmed", judgeKey: first.best, confidence: first.confidence };
  if (first.confidence < CONF_MIN) return { status: "abstain", judgeKey: first.best, confidence: first.confidence };

  // First vote flags a defect with confidence — gather more votes to confirm before dropping.
  const votes: JudgeVote[] = [first];
  for (let i = 1; i < maxVotes; i++) {
    const v = await judgeOnce(item, signal);
    if (v) votes.push(v);
  }
  const confident = votes.filter((v) => v.confidence >= CONF_MIN);
  if (confident.length < Math.ceil(maxVotes / 2)) return { status: "abstain", judgeKey: first.best };

  // Majority independent choice among confident votes.
  const tally: Record<string, number> = {};
  for (const v of confident) tally[v.best] = (tally[v.best] || 0) + 1;
  const top = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
  const majority = top[1] > confident.length / 2 ? (top[0] as Letter) : null;
  const avgConf = confident.reduce((s, v) => s + v.confidence, 0) / confident.length;

  if (majority && majority !== key) {
    return { status: "wrong", judgeKey: majority, confidence: avgConf,
      note: `independent R&W judge (${top[1]}/${confident.length} confident votes) chose ${majority}, not the keyed ${key}: ${first.reason}` };
  }
  // Judge agrees on the key but flags other defensible options (ambiguous item).
  const ambiguityVotes = confident.filter((v) => v.best === key && v.alsoDefensible.length > 0);
  if (ambiguityVotes.length > confident.length / 2) {
    const others = [...new Set(ambiguityVotes.flatMap((v) => v.alsoDefensible))];
    return { status: "ambiguous", judgeKey: key, confidence: avgConf,
      note: `R&W judge finds option(s) ${others.join(",")} also defensible, not a single best answer` };
  }
  return { status: "abstain", judgeKey: first.best, confidence: avgConf };
}

// Batch judge R&W items concurrently; returns a note per item_id when the judge FAILS it
// (wrong/ambiguous). Confirmed/abstain -> no note. Never throws.
export async function judgeRWBatch(items: Item[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  await Promise.all(items.map(async (it) => {
    try {
      const v = await judgeRWAnswer(it);
      if ((v.status === "wrong" || v.status === "ambiguous") && v.note) out[it.item_id] = v.note;
    } catch { /* fail-open */ }
  }));
  return out;
}

// One vote is enough here: a question that isn't confirmed is replaced, whatever the reason.
export async function judgeRWResults(items: Item[], signal?: AbortSignal): Promise<Record<string, JudgeVerdict>> {
  return Object.fromEntries(await Promise.all(items.map(async (item) => [item.item_id, await judgeRWAnswer(item, 1, signal)])));
}
