# Fidelity ingestion pipeline

Turns the real College Board SAT corpus (`~/Desktop/SAT PDF DATA/`, question-only
images) into per-subsection **exemplar banks** that few-shot the generator, plus a
deterministically-verified math answer set. Proof-of-concept covers one Math subsection
(`alg-linear-eq-one-var`) and one R&W subsection (`rw-words-in-context`).

## Stages

1. **Extract** — `extract.py`
   Pulls each question image (DCTDecode = raw JPEG XObject, no PIL needed) and pairs it
   with its official CB question ID. Pairing is deterministic: images are ordered by
   content-stream draw order (= visual top-to-bottom), and the page's text-layer table
   maps question-number → 8-hex CB id in the same order. Emits `<cb_id>.jpg` + `manifest.json`.
   ```
   python3 extract.py "<subsection folder>" <spec_id> corpus/exemplars/raw
   ```
   Raw JPEGs are git-ignored (CB copyright); only manifests + transcriptions are tracked.

2. **Transcribe** — vision (Claude reads each JPEG → structured JSON)
   Output: `corpus/exemplars/transcribed/<spec_id>.json` with
   `{cb_id, item_type, tier_est, passage?, stem, options, key}`.

3. **Derive/confirm math answers** — `build-verify.mjs` then `derive-answers.mjs`
   Reuses the PRODUCTION verifier (`lib/mathverify.ts`, transpiled to `.build/`). For each
   item it asks the solver which option letter it *confirms*; agreement with the transcribed
   key is logged. Conservative by design — abstains on word problems / concept items /
   fraction-valued keys (no false positives).
   ```
   node build-verify.mjs
   node derive-answers.mjs corpus/exemplars/transcribed/<spec_id>.json corpus/exemplars/transcribed/<spec_id>.derived.json
   ```

4. **Wire into generation** — `lib/exemplars.ts`
   Loads the transcribed bank and injects a curated, type-diverse set of real items into the
   system prompt (`assemblePrompt`, gated by `GenParams.use_exemplars`). Framed strictly as
   reference-only: the model must never reproduce a passage, number, or answer.

## Before/after

`gen-compare.mjs <spec_id> [count]` generates a batch with exemplars OFF then ON through the
real prompt assembler + LLM client, writing `corpus/exemplars/compare/<spec_id>.{before,after}.json`.
`check-gen.mjs <file>` runs the math verifier over a generated batch to catch wrong keys.

## Adding a subsection

Run stages 1–3 for its corpus folder, then it is automatically picked up by `lib/exemplars.ts`.
No engine code changes needed — the pipeline is spec-agnostic.
