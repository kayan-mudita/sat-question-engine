// Shared, dependency-free helpers for the "questions with images" feature. Imported by
// both the client (/generate UI) and the server (route + verify) so they agree on
// (a) which subsections can realistically produce a figure and (b) what counts as one.
import type { Item } from "./specpack";

// Domains where most items carry a figure (diagram/graph/table/plot/number line).
export const FIGURE_DOMAINS = ["Geometry and Trigonometry", "Problem-Solving and Data Analysis"];

// Graph-based Algebra/Advanced subsections that can also render a figure even though
// their domain isn't "visual" by default.
export const FIGURE_SUBSECTIONS = new Set([
  "alg-linear-functions",
  "alg-linear-eq-two-var",
  "alg-systems-linear-eq",
  "alg-linear-inequalities",
  "adv-nonlinear-functions",
  "adv-nonlinear-eq-systems",
  // R&W: quantitative Command of Evidence pairs a passage with a data display.
  "rw-command-of-evidence",
]);

export function figureCapable(s: { id: string; domain: string }): boolean {
  return FIGURE_DOMAINS.includes(s.domain) || FIGURE_SUBSECTIONS.has(s.id);
}

// "Has an image": a figure on the stem OR figures attached to the answer choices
// ("which graph?" items). Per the product decision, both count.
export function hasFigure(item: Pick<Item, "figure" | "optionFigures">): boolean {
  if (item.figure) return true;
  const of = item.optionFigures;
  return !!of && Object.values(of).some(Boolean);
}
