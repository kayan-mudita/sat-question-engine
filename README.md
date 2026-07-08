# SAT Question Engine

Generate original, test-faithful SAT questions in any subsection style. Built for tutoring — pick a subsection + parameters, generate verified items, export to xlsx/print.

**Live:** https://sat-question-engine1.netlify.app · access code seeded via `ACCESS_CODES` env.

## How it works
The IP is the **SpecPack** — one canonical JSON per SAT subsection (`specs/*.json`) encoding the difficulty rubric (p-value-anchored levers), item-type taxonomy + faithful frequency weights, distractor archetypes, parameterized shells (key-first), fidelity constraints, CB phrasing library, and code-verification rules. The engine is **spec-agnostic**: add a new style = drop in a new SpecPack, zero code change.

Flow: SpecPack + params → `lib/prompt.ts` assembles the prompt → OpenRouter (Claude Sonnet 4.6) generates → `lib/verify.ts` runs structural checks (and the Python sympy service if `VERIFY_SERVICE_URL` is set) → items render, save to Library, export.

## Coverage
19 Math SpecPacks: Algebra (5), Advanced Math (3), Geometry & Trigonometry (4), Problem-Solving & Data Analysis (7). Reading & Writing = next wave.

## Stack
Next.js 14 (App Router, TS, Tailwind) on Netlify · Netlify Blobs (banks/runs/usage) · jose JWT auth (access codes, multi-tenant by org) · OpenRouter generation · Python FastAPI + sympy verifier (`verification-service/`, deploy separately).

## Env vars (Netlify)
- `OPENROUTER_API_KEY` — generation (required)
- `AUTH_SECRET` — JWT signing (required)
- `ACCESS_CODES` — `code:org:user:role:monthlyLimit,...` (required; gates access + sets per-org limits)
- `SAT_GEN_MODEL` — default `anthropic/claude-sonnet-4.6`
- `VERIFY_SERVICE_URL` — optional; faithful sympy re-solve. Without it, JS structural verification runs.

## Dev
```
npm install
npm run validate-specs   # validate all SpecPacks
npm run smoke            # structural smoke over all specs
npm run coverage         # coverage report
npm run build
```

## Notes
- Generation is keepalive-streamed and the client requests in chunks of 5 to stay under the serverless idle timeout.
- The Python verifier deploys to Railway/Render — see `verification-service/README.md`. Then set `VERIFY_SERVICE_URL`.
- Adding a subsection: author `specs/<id>.json` to the schema (`schema/specpack.schema.json`) using `docs/SPEC_AUTHORING_GUIDE.md`; it appears in the UI automatically.
