# SAT Question Engine — Session Handoff

_Working copy: `/Users/akashmishra/SAT/sat-question-engine` · Deployed: https://sat-question-engine1.netlify.app · Repo: https://github.com/akashmishra17/sat-question-engine (branch `main`)_

## The product
A SaaS that generates original, test-faithful SAT questions, **being sold to consumers**. Spec-driven: one `specs/*.json` SpecPack per SAT subsection encodes the difficulty rubric, item-type frequencies, distractor archetypes, key-first shells, phrasing library, and calibration — reverse-engineered from a real SAT corpus. Engine (`lib/prompt.ts` → LLM → `lib/verify.ts`) is spec-agnostic.

## Deploy / access
- Live site: **sat-question-engine1.netlify.app** (auto-deploys from GitHub `main`). Old site `sat-question-engine.netlify.app` still exists.
- App access code: **`akash-admin`** (env `ACCESS_CODES` on Netlify). Local `.env.local` uses `kayan-admin`.
- Pushing: personal-access-token over HTTPS to the `akash` remote; tokens are pasted per-push and rotated (never stored). Committer identity is unset (shows `Akash <…localdomain>`).
- Local dev: `PORT=3001 npm run dev`. NOTE: Netlify Blobs (banks/library/presets/usage) do NOT work under plain `next dev` — use `netlify dev` for persistence, or the app degrades gracefully (Library shows empty).

## What was built/fixed this session (all pushed)
1. **R&W topic diversity** — banned-cliché list + seeded domain palette + cross-chunk topic memory (was repeating e.g. bioluminescence).
2. **Underlined/bolded passage portions** — `[U]…[/U]`/`[B]…[/B]` markers rendered by `RichText`; verify enforces consistency.
3. **Public-domain passages** — `corpus/passages.json` (16 vetted texts) + a "passage source" toggle; `lib/corpus.ts` retrieval; attribution rendered.
4. **Attribute filters + "Has image"** — `lib/constraints.ts`, multi-select dropdowns on /generate and /library; figure-required top-up loop.
5. **Answer-key randomization** — `lib/answer-balance.ts` shuffles which letter holds the key (was always A/B); numeric options stay sorted with straddled distractors.
6. **`$N$` rendering fix** — plain numbers wrapped in `$…$` rendered literal dollar signs; fixed in `RichText`.
7. **Serverless timeout fixes** — 1 item per request (`CHUNK_CAP`/`CHUNK`), client-side retry/refill, clean retryable errors (was "Server error (200)" = function killed mid-stream).
8. **Figure renderer audit (17-agent workflow)** — uniform geometry scaling (circles round, on-circle points exact), angle minor-arc, no stray dots, tables render KaTeX + column alignment, function-graph point clipping + axis labels + label placement, multi-series dot/box plots, 3-D solid faces (ellipses), scatter explicit best-fit/bounds. Deterministic point constructs (`foot`/`intersection`/`midpoint`/`onCircle`, `markIntersections`).
9. **Graph-system correctness** — verify that a graphed system's keyed answer is a real intersection; drop-and-regenerate for strict subsections; sanitize leaked chain-of-thought rationales; key-first shell rewrite for the two systems subsections.
10. **Universal math-answer verifier** (`lib/mathverify.ts`) — parses stem equations, computes the true answer, checks the key. Covers: solve-for-x, solve-then-evaluate (x-trap), stem/graph systems, function evaluation `f(k)`, and "which is equivalent" (numeric identity sampling). CONSERVATIVE — abstains when unsure (0 false positives verified). Strict-drop subsections: `alg-systems-linear-eq`, `adv-nonlinear-eq-systems`, `alg-linear-eq-one-var`, `adv-nonlinear-functions`, `adv-equivalent-expressions`.

## Key files
`lib/prompt.ts` (assembler) · `lib/verify.ts` (structural + answer checks + `sanitizeItem`) · `lib/mathverify.ts` (answer verification) · `lib/mathexpr.ts` (expr compile + intersections + equivalence) · `lib/figures/index.tsx` (SVG renderer) · `lib/figure-spec.ts` (FigureSpec + FIGURE_SPEC_PROMPT) · `lib/constraints.ts` · `lib/answer-balance.ts` · `app/api/generate/route.ts` (STRICT_SUBSECTIONS, top-up loop) · `scripts/audit-figures.ts` (dev helper, has embedded dev token — untracked).

## THE BIG NEXT THING: real SAT corpus (fidelity)
- **Location: `~/Desktop/SAT PDF DATA/`** with `MATH QS/` (57 PDFs) and `R&W QS/` (30 PDFs), organized domain → subsection, 3 question-set PDFs each.
- **~1,393 authentic College Board SAT items across all 29 subsections**, each rendered as a legible image with its official CB question ID. **Question-only — NO answer keys or rationales in the files.**
- Extraction works: `pypdf`/`pillow` installed; images are DCTDecode JPEGs extractable directly (see the throwaway scripts in `/tmp`). Poppler/Quartz NOT available; brew blocked by perms.
- **Why it matters:** closes the #1 gap — "SAT-faithful is asserted, not measured." Enables (a) few-shot exemplars per subsection, (b) recalibrating thin/zero specs — notably **`rw-words-in-context` was built with corpus=0 but 75 real WIC items exist here**; also Evaluating Statistical Claims (11), Sample Stats & Margin of Error (17), (c) a math eval set (auto-solve items with the verifier).
- **Pipeline — POC DONE (this session), see `scripts/ingest/README.md`.** `extract.py` pulls each question image (DCTDecode raw JPEG) and pairs it with its CB id deterministically (content-stream draw order matched to the page text-layer id table). Vision-transcribe → `corpus/exemplars/transcribed/<spec_id>.json`. `derive-answers.mjs` derives/confirms math keys via the real `lib/mathverify.ts` (transpiled). `lib/exemplars.ts` injects a curated, type-diverse set into the prompt (gated by `GenParams.use_exemplars`). Before/after via `gen-compare.mjs` + `check-gen.mjs`.
  - POC ran on **`alg-linear-eq-one-var`** (65 items) and **`rw-words-in-context`** (111 items — more than the 75 estimate). Extraction: no unmatched pages. Math derive: 12/12, **0 mismatches** (4 verifier-confirmed, 8 conservatively abstained). Before/after math: exemplars-off produced a **wrong-keyed** item the verifier caught; exemplars-on: 3/3 verifiable correct, 0 wrong.
  - **`rw-words-in-context` re-authored** from the corpus (was `source_corpus_size:0`, now 111): real split is **~50/50** completion vs meaning-in-context (not 60/30/10); meaning-in-context uses **literary/poetic excerpts + attribution line + underlined target + single-word alternate-sense distractors**. Regeneration now produces literary framing that was 100% absent before. Added a **no-false-attribution** passage-source policy (original passages get a clean author-less frame; never attribute invented text to a real author/work). Schema gained `meta.corpus_note` + `fidelity.passage_source_policy`.
  - **Raw CB images are git-ignored** (copyright) — only manifests + transcriptions tracked. `scripts/audit-figures.ts` stays untracked (embedded dev token) and is now gitignored.
  - **NEXT:** roll the pipeline across the other 27 subsections (esp. thin specs: Evaluating Statistical Claims n=11, Sample Stats & Margin of Error n=17); build the R&W LLM-judge for answer-correctness; consider a vetted item-bank from confirmed math items.
  - ⚠️ **OpenRouter credits nearly exhausted** — live generation 402'd mid-session (only ~2.3k tokens affordable). Top up before more `gen-compare` / live generation. One nuance unverified for lack of credits: whether the tightened frame rule fully suppresses the word "fictional"/"author" in generated attributions (spec rule is in place; needs one confirming run).
  - ⚠️ **Legal:** transcribed exemplar passages include short excerpts of some in-copyright works (e.g. a ~30-word *Life of Pi* 2001 quote) used as internal calibration references. Fold into the pending legal review.

## Remaining verification gaps (rely on the model)
Geometry/trig numeric answers (from figure coords), PSDA statistical reasoning & two-way-table probability, and all of R&W answer-correctness (needs an LLM-judge: confirm exactly one defensible option). Also product needs: vetted item-bank (vs live generation) for cost/latency at scale, full adaptive tests + scaled scoring, "report this question" feedback loop, and legal review (SAT is a College Board trademark).
