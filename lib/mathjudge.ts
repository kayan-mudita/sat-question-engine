// Second method for math answers that code can't work out: a model from another company solves
// the question without seeing the key. Agreement confirms it; anything else blocks it.
import { answerMatches } from "./attempts";
import { generateJSON, hasKey, independentChecker, GEN_MODEL, JUDGE_MODEL } from "./anthropic";
import { lastJsonObject } from "./rwjudge";
import type { Item, VerificationCheck } from "./specpack";

export async function solveBlind(item: Item, signal?: AbortSignal): Promise<VerificationCheck | null> {
  if (!hasKey() || !independentChecker(GEN_MODEL, JUDGE_MODEL)) return null;
  const mc = item.format === "MC";
  const system = [
    "You check SAT math questions. Solve the question yourself from the information given. You are not told the intended answer.",
    "Use only what the question and its figure data state. If information is missing or contradictory, or if no choice or more than one choice is correct, the question is flawed.",
    `Reply with only a JSON object: {"flawed": true or false, "answer": ${mc ? '"A", "B", "C" or "D"' : '"the value, as an integer, decimal or fraction"'}, "problem": "a short reason if flawed, otherwise empty"}`,
  ].join("\n");
  const user = [item.stem,
    item.figure ? `Figure data: ${JSON.stringify(item.figure)}` : "",
    ...(mc ? (["A", "B", "C", "D"] as const).map((k) => `${k}. ${item.options?.[k] ?? ""}${item.optionFigures?.[k] ? ` ${JSON.stringify(item.optionFigures[k])}` : ""}`) : []),
  ].filter(Boolean).join("\n");
  const checker = "second-solver";
  try {
    // The allowance covers a reasoning model's hidden thinking as well as the short reply.
    const reply = JSON.parse(lastJsonObject(await generateJSON(system, user, 6000, JUDGE_MODEL, signal)) ?? "null");
    if (typeof reply?.flawed !== "boolean") return { checker, status: "unavailable", note: "The second solver gave no usable answer" };
    if (reply.flawed) return { checker, status: "failed", note: `The second solver found a problem: ${String(reply.problem ?? "").slice(0, 160)}` };
    const given = String(reply.answer ?? "").trim();
    const agree = mc ? given.toUpperCase() === item.key : answerMatches("SPR", item.key, item.spr_accepted_forms, given.replace(/^\$|[$%,]/g, ""));
    return agree ? { checker, status: "confirmed" } : { checker, status: "failed", note: "The second solver got a different answer" };
  } catch { signal?.throwIfAborted(); return { checker, status: "unavailable", note: "The second solver couldn't be reached" }; }
}
