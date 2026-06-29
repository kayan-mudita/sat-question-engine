// Client-safe constants for the "real public-domain passage" feature. No Node imports,
// so this is safe to bundle in the browser (the /generate Source filter uses it).

export const RW_CROSS_TEXT_ID = "rw-cross-text-connections";

// R&W subsections whose items can be built on a real source passage. These are the
// Information & Ideas + Craft & Structure skills. The Expression of Ideas / Standard
// English Conventions subsections use purpose-built sentences, not literary excerpts.
export const RW_SOURCE_ELIGIBLE = new Set<string>([
  "rw-central-ideas-details",
  "rw-command-of-evidence",
  "rw-inferences",
  "rw-words-in-context",
  "rw-text-structure-purpose",
  RW_CROSS_TEXT_ID,
]);

export function supportsSourcePassages(subsectionId: string): boolean {
  return RW_SOURCE_ELIGIBLE.has(subsectionId);
}
