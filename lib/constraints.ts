// Shared, dependency-free attribute-filter model. Used by:
//  - generation (prompt directives + post-gen filtering/top-up in the API route)
//  - library search (filtering already-saved items on the client)
// Type-only imports keep this safe to bundle in the browser.
import type { Item, Format, Tier } from "./specpack";
import { hasFigure } from "./figure-capable";

export interface GenConstraints {
  figure?: "required" | "any";   // "required" → every item must carry a figure / optionFigures
  formats?: Format[];            // allowed formats (e.g. ["MC"] for multiple-choice only)
  tiers?: Tier[];               // allowed difficulty tiers
  type_tags?: string[];          // allowed item-type tags (subsection-specific)
  keyword?: string;              // topical steer (generation) / substring search (library)
}

// Whether any constraint that must be enforced structurally is set. Keyword is excluded
// here — for generation it's a soft steer, not a hard drop filter.
export function hasHardConstraint(c?: GenConstraints): boolean {
  if (!c) return false;
  return c.figure === "required"
    || (c.formats?.length ?? 0) > 0
    || (c.tiers?.length ?? 0) > 0
    || (c.type_tags?.length ?? 0) > 0;
}

// Structural match used to filter generated items (and to flag verify violations).
// Keyword is intentionally NOT applied here — see matchesQuery for library search.
export function matchesStructural(item: Item, c?: GenConstraints): boolean {
  if (!c) return true;
  if (c.figure === "required" && !hasFigure(item)) return false;
  if (c.formats?.length && !c.formats.includes(item.format)) return false;
  if (c.tiers?.length && !c.tiers.includes(item.tier)) return false;
  if (c.type_tags?.length && !c.type_tags.includes(item.type_tag)) return false;
  return true;
}

// Full match including keyword substring — used for searching the saved library.
export function matchesQuery(item: Item, c?: GenConstraints): boolean {
  if (!matchesStructural(item, c)) return false;
  const kw = c?.keyword?.trim().toLowerCase();
  if (kw) {
    const hay = [
      item.stem,
      item.passage,
      item.topic,
      item.rationale,
      ...(item.options ? Object.values(item.options) : []),
    ].filter(Boolean).join(" ").toLowerCase();
    if (!hay.includes(kw)) return false;
  }
  return true;
}

// Human-readable reasons an item fails the structural constraints (for verify notes).
export function structuralViolations(item: Item, c?: GenConstraints): string[] {
  const out: string[] = [];
  if (!c) return out;
  if (c.figure === "required" && !hasFigure(item)) out.push("image required but item has no figure or optionFigures");
  if (c.formats?.length && !c.formats.includes(item.format)) out.push(`format ${item.format} not in requested [${c.formats.join(", ")}]`);
  if (c.tiers?.length && !c.tiers.includes(item.tier)) out.push(`tier ${item.tier} not in requested [${c.tiers.join(", ")}]`);
  if (c.type_tags?.length && !c.type_tags.includes(item.type_tag)) out.push(`type ${item.type_tag} not in requested [${c.type_tags.join(", ")}]`);
  return out;
}
