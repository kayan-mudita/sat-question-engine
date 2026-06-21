# SpecPack Authoring Guide (for spec-extraction agents)

You convert ONE SAT subsection's source corpus into a canonical **SpecPack JSON** that the generation engine consumes. Engine is spec-agnostic — quality of the SpecPack IS the quality of generated questions.

## Inputs you have
- **Schema (binding):** `schema/specpack.schema.json` — your output MUST validate against it.
- **Gold template (mimic this depth + shape):** `specs/alg-linear-eq-one-var.json`.
- **Your source PDFs:** the subsection folder under `~/Downloads/MD Files/MD Files/...` (read them all).
- **Existing prose spec (if present):** any `.md` in that folder — mine it, then serialize into JSON. Do NOT just copy prose; structure it.

## Method (corpus → spec)
1. **Read every source PDF** in your subsection. These are the reference corpus.
2. **Audit item types** — tag each source item, count frequencies → `type_taxonomy[].weight_pct` (must sum ~100). Keep faithful drift; don't flatten rare types to zero.
3. **Audit difficulty** — infer Easy/Medium/Hard per item using the through-line ("where does a fluent student fail?"), tally → `calibration.tier_distribution`. Define 5 (math) levers 0/1/2 + override rules that floor/cap difficulty.
4. **Audit distractors** — for MC items, classify each wrong option into archetypes (PU/AC/OO/OC for math; define your own set if the subsection needs it) and compute per-tier proportions.
5. **Write parameterized shells** — one per major type. KEY FORMULA FIRST, then each distractor as a named error-path formula. These are what the engine instantiates.
6. **Capture fidelity** — MC:SPR ratio, difficulty mix, SPR placement, hard constraints, a default 20-slot blueprint.
7. **Phrasing library** — verbatim College-Board stem phrasings observed in the corpus (vary nouns/numbers only).
8. **Skill-boundary policy + avoid-list** — what drift to preserve, what formats to ban.
9. **Verification rules** — structured, code-checkable assertions (independent re-solve, distractor leak, griddability, tier match, Desmos/back-sub resistance). Each gets `on_fail: regenerate|repair|flag`.
10. **Calibration** — tier distribution, format split, calibration anchors (concrete example items → score → tier), and the recurring "hard engines".

## Output
- Write exactly one file: `specs/<your-id>.json` (id = stable kebab slug you are told to use).
- It must be valid JSON and pass `node scripts/validate-specs.mjs`.
- After writing, run the validator on your file and fix any errors before finishing.
- Return a 4-line summary: corpus size, #types, tier distribution, #shells.

## Quality bar
- Match the gold template's **depth** — same level of detail in levers, shells, distractor paths, anchors.
- Be faithful to the corpus distribution, not idealized. If the source leans Medium with a Hard tail, say so.
- Geometry/Trig: include figure-description conventions (since stems reference figures); note where Desmos/calculator caps difficulty.
- PSDA: many items are table/graph/context based — encode how data is presented and the read-vs-compute distinction.
- Every shell's KEY must be independently recomputable from the stem template (the verifier will try).
