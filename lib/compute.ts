// The writer gives the arithmetic behind its answer and each numeric wrong choice; code does the
// sums. A mismatch rejects the question. A match only shows the numbers are consistent, not that
// the right question was solved, so it never counts as confirming an answer.
import { latexToExpr } from "./mathverify";
import { evaluate } from "./solve";
import type { Item } from "./specpack";

const value = (text: unknown): number | null => {
  const expr = latexToExpr(String(text ?? "").replace(/\\?[$%]|\\text\{[^}]*\}|°/g, "").replace(/\^\s*\\circ/g, ""));
  return expr ? evaluate(expr) : null;
};
function agrees(printed: string, computed: number, rounded: boolean): boolean {
  const shown = value(printed);
  if (shown === null) return true; // Not a plain number, so there is nothing to compare.
  if (Math.abs(shown - computed) <= 1e-6 * Math.max(1, Math.abs(computed))) return true;
  const places = printed.match(/\.(\d+)/)?.[1].length ?? 0;
  return rounded && Math.abs(shown - computed) <= .5 * 10 ** -places + 1e-9;
}
export function computeErrors(item: Item): string[] {
  const c = item.qa?.compute;
  if (!c || typeof c !== "object") return [];
  const rounded = item.format === "SPR" ? /\.\d{2,}/.test(item.key) : /closest|approximat|nearest|about|best estimate/i.test(item.stem);
  const errors: string[] = [];
  const check = (label: string, printed: string | undefined, work: unknown) => {
    if (typeof work !== "string" || work.length > 300 || !printed) return;
    const result = value(work);
    if (result !== null && !agrees(printed, result, rounded)) errors.push(`${label} doesn't equal its own arithmetic`);
  };
  check("The answer", item.format === "SPR" ? item.key : item.options?.[item.key as "A"], c.answer);
  if (item.format === "MC" && c.wrong && typeof c.wrong === "object")
    for (const letter of ["A", "B", "C", "D"] as const) if (letter !== item.key) check(`Choice ${letter}`, item.options?.[letter], c.wrong[letter]);
  return errors;
}
