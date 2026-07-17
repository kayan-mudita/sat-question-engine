# SAT Fidelity Ingestion — Summary

_Last updated 2026-07-17. Companion to `HANDOFF.md`. Pipeline docs: `scripts/ingest/README.md`._

## What this is

The engine generates original SAT questions from `specs/*.json`. The #1 gap was that
"SAT-faithful" was **asserted, not measured**, and generated answers were **unverified**.
This effort closed both gaps using the real College Board corpus (`~/Desktop/SAT PDF DATA/`,
question-only images) via a repeatable pipeline.

**Status: all 29 of 29 subsections done.** 186 real CB items vision-transcribed into
per-subsection exemplar banks; independent answer-verification now covers every subsection
family.

## The recipe (per subsection)

1. **Extract** (`scripts/ingest/extract.py`) — pull each question image (DCTDecode JPEG) and
   pair it with its official CB question id (content-stream draw order ↔ page text-layer id table).
2. **Transcribe** (vision) — `corpus/exemplars/transcribed/<spec_id>.json`: `{cb_id, item_type,
   stem, options, key, passage?}`.
3. **Assess spec** — compare item-type mix to the corpus. Finding: most specs were already
   well-calibrated; only `rw-words-in-context` (built with corpus=0) needed re-authoring.
   Undercounted `source_corpus_size` values corrected; each spec got a `corpus_note`.
4. **Wire** — `lib/exemplars.ts` injects a curated, type-diverse set of real items into the
   generation prompt (reference-only; never copied). Automatic once a bank file exists.
5. **Verify** — a deterministic checker per computable family, or the LLM judge for R&W.
   Verified subsections are added to `STRICT_SUBSECTIONS` (a flagged item is dropped-and-
   regenerated, never shipped). **17 subsections are STRICT.**

## Verification coverage

| Verifier | Subsections / item types | Notes |
|---|---|---|
| `mathverify.ts` | solve-for-x, function eval f(k), equivalence, systems/graph intersections | pre-existing |
| `statverify.ts` | PSDA sample-stats (scale-up, margin-of-error), percentages, probability | |
| `statsverify.ts` | one-variable data (mean/median/range/mode, solve-missing, compare-means) — inline lists | |
| `ratioverify.ts` | ratio-simplify, unit-rate, proportion-solve, single-step unit conversion | |
| `geoverify.ts` | circle equation/radius/center, Pythagorean, degree↔radian, mensuration (area/perimeter), triangle-angle-sum | |
| `linverify.ts` | perpendicular/parallel slope, linear-model eval, "which value could be" ranges | |
| `rwjudge.ts` | **all R&W answer-correctness** — independent LLM judge, answers blind, escalates to a vote | |

**Guiding principle:** every verifier is **conservative** — it confirms, flags a definite
error, or abstains; it never guesses. Validated **0 false positives** on all transcribed
ground truth, and repeatedly re-tested against generated output (which caught real bugs the
ground-truth set missed, e.g. reverse/successive-percent, general-form leading coefficient).

## The R&W judge — reliability by domain

- Validated on real CB-keyed items: **Words in Context 13/13, Transitions 8/8, Inferences
  6/6, Text-Structure 6/6, Central Ideas 4/4, Cross-Text 5/5, Command-of-Evidence 6/6,
  Rhetorical Synthesis 6/6** — 100% agreement on meaning-based R&W (and it catches wrong keys
  when they're flipped). The three formerly-thin banks were enlarged 2026-07-17 and every
  new key was judge-confirmed (conf 0.92-1.00, 0 disagreements).
- **Weaker on fine punctuation** (Standard English Conventions: boundaries, form-structure-
  sense): ~87% — it once preferred a sentence fragment over the correct comma. So the judge is
  only **authoritative** on that domain when `SAT_RW_JUDGE_MODEL` points at a stronger model;
  otherwise it's skipped there (a false drop churns correct items; a shared bias could pass a
  wrong one).

## What still relies on the model (known gaps)

- Math numbers that live **inside a diagram** (trig ratios / special triangles / arc-sector
  from a figure, angle relationships off a diagram, scatterplot/line-graph reading).
- PSDA two-way-table probability and table/box-plot statistics (values in a figure).
- R&W fine-grammar until `SAT_RW_JUDGE_MODEL` is set.

## Env / ops

- `SAT_RW_JUDGE` (default on) — R&W answer judge; set `0` to disable (cost).
- `SAT_RW_JUDGE_MODEL` — stronger/different judge model (recommended for grammar subsections).
- `SAT_RW_JUDGE_CONF` (default 0.7). Generation runs on OpenRouter (`OPENROUTER_API_KEY`).
- Raw CB images are git-ignored (copyright); only manifests + transcriptions are tracked.
- ⚠️ Legal: a few transcribed exemplar passages include short excerpts of in-copyright works
  used as internal calibration references — fold into the pending legal review.

## Next opportunities

- ~~Enlarge the thin R&W banks (cross-text/command/rhetorical).~~ **DONE 2026-07-17** —
  now 5/6/6 items respectively; command-of-evidence gained text-quotation + table/data
  variants. All new keys judge-confirmed (0 disagreements).
- Extend verifiers into figure-based items (would need figure parsing).
- A vetted item-bank built from verifier/judge-confirmed items (cost/latency at scale).
- Set `SAT_RW_JUDGE_MODEL` on Netlify to a strong model to re-enable grammar judging.
