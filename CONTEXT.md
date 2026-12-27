# Historical context — see README.md for current behavior

# SAT Question Engine — Cold-Start Context

Pick-up doc for someone with zero prior context. Last updated 2026-06-21.

## What this is
A SaaS that generates original, test-faithful **SAT questions** in any subsection style. A tutor picks a subsection + parameters, generates verified items (with rendered math + figures), edits/keeps them, saves to a Library, exports to printable worksheets, and can assign them as auto-graded student quizzes with analytics. Built to sell to tutoring customers.

**Live:** https://sat-question-engine1.netlify.app
**Access code:** `<configured-access-code>` (seeded via `ACCESS_CODES` env; format `code:org:user:role:monthlyLimit`).
**Netlify site:** `sat-question-engine1` (GitHub-connected, auto-deploys from `main`; fill in site id/team). An older manual-deploy site `sat-question-engine` (id `60c83df5-2dcb-49ca-b1c0-3b52564caf2f`) also exists.

## The core idea (the moat)
The IP is the **SpecPack**: one canonical JSON per SAT subsection (`specs/*.json`, schema in `schema/specpack.schema.json`) reverse-engineered from a real SAT prep corpus. Each encodes the difficulty rubric (p-value-anchored levers + overrides), item-type taxonomy with faithful frequency weights, distractor archetypes with per-tier proportions, key-first parameterized shells, fidelity constraints, CB phrasing library, and code-verification rules.

The **engine is spec-agnostic**: `lib/prompt.ts` turns any SpecPack + params into an LLM prompt; the model returns items; `lib/verify.ts` checks them. **Adding a new question style = drop in a new SpecPack JSON. Zero code change.**

29 SpecPacks ship today: 19 Math (Algebra, Advanced Math, Geometry/Trig, Problem-Solving & Data Analysis) + 10 Reading & Writing.

## Architecture
- **Next.js 14** (App Router, TS, Tailwind) deployed on **Netlify** (`@netlify/plugin-nextjs`).
- **Generation:** OpenRouter (OpenAI-compatible) on `anthropic/claude-sonnet-4.6` — `lib/anthropic.ts`. Requests are **chunked (3/req) + keepalive-streamed** to beat Netlify's ~30s idle timeout (see `app/api/generate/route.ts`).
- **Figures:** deterministic SVG, NOT AI images (math must be correct). `lib/figure-spec.ts` (the `FigureSpec` union the model emits) + `lib/figures/` (renderer: function graphs, geometry, scatter/dot/box/bar plots, two-way tables, number lines).
- **Math typesetting:** KaTeX via `components/RichText.tsx` (renders `$...$`, auto-upgrades loose `x^2`/`3/4`, treats `$5` as currency).
- **Persistence:** Netlify Blobs, org-scoped. `lib/store.ts` (banks, runs, usage), `lib/orgconfig.ts` (branding, presets), `lib/attempts.ts` (quiz attempts).
- **Auth:** jose JWT cookie from an access code → `{ org, user, role, limit }`. `lib/auth.ts` + `middleware.ts` gate everything except `/login` + `/api/health`.
- **Verification:** `lib/verify.ts` runs JS structural checks (MC option integrity, SPR griddability, find-expression x-trap). A faithful Python+sympy re-solver exists in `verification-service/` but is **NOT deployed** (see Pending).

## Pages / routes
- `/generate` — main tool: subsection picker, presets, sliders, live results, per-item regenerate/variant/easier/harder/edit/star/delete, save, export, worksheet.
- `/builder` — assemble a multi-subsection mixed test.
- `/library` — saved sets; expand/preview, export, worksheet/teacher-PDF links, Practice (quiz).
- `/worksheet?bank=<id>&edition=student|teacher|key` (or `?src=session`) — print-to-PDF worksheet with figures + branding.
- `/quiz?bank=<id>` — student mode, auto-graded, per-question review.
- `/dashboard` — coverage + recent runs. `/analytics` — accuracy by subsection/tier/skill. `/account` — usage, branding (owner-only), presets.
- API: `/api/generate`, `/api/generate/item`, `/api/specs`, `/api/banks` (+`/[id]`), `/api/export`, `/api/org`, `/api/presets`, `/api/attempts`, `/api/analytics`, `/api/runs`, `/api/usage`, `/api/health`, `/api/auth/*`.

## Run locally
```
npm install
# .env.local:
#   OPENROUTER_API_KEY=sk-or-...
#   AUTH_SECRET=<random 32+ hex>
#   ACCESS_CODES=<configured-access-code>:mudita:kayan:owner:100000
#   SAT_GEN_MODEL=anthropic/claude-sonnet-4.6
npm run dev          # http://localhost:3000
npm run validate-specs   # validate all SpecPacks
npm run smoke            # structural smoke over all specs
npm run coverage         # coverage report
npm run build
```
Netlify Blobs work in `netlify dev`; with `next dev` they may be limited — prefer `netlify dev` for full persistence.

## Env vars (set on Netlify; never commit secrets)
`OPENROUTER_API_KEY` (required), `AUTH_SECRET` (required), `ACCESS_CODES` (required), `SAT_GEN_MODEL` (default sonnet-4.6), `VERIFY_SERVICE_URL` (optional — enables the sympy verifier).

## Deploy
Netlify is connected to the GitHub repo (`akashmishra17/sat-question-engine`) for continuous deployment: **pushing to `main` auto-builds and deploys to prod.** A failing `next build` blocks the deploy — watch the Deploys tab if a change doesn't go live. Manual fallback (Node required): `netlify link` (pick the `sat-question-engine1` site) then `netlify deploy --build --prod`. CI in `.github/workflows/ci.yml` runs validate-specs + smoke + tsc + build.

## Add a new subsection style
Author `specs/<id>.json` to the schema, using `docs/SPEC_AUTHORING_GUIDE.md` and the gold templates (`specs/alg-linear-eq-one-var.json` for Math, `specs/rw-words-in-context.json` for R&W). Run `node scripts/validate-specs.mjs specs/<id>.json`. It appears in the UI automatically.

## What was built (3 waves)
- **Wave 1:** KaTeX math, SVG figure system, chunked keepalive streaming, per-item actions, Generate redesign.
- **Wave 2:** Worksheet/Teacher-PDF with figures, mixed-test Builder, branding + saved presets, toasts/searchable picker/skeletons.
- **Wave 3:** 10 R&W SpecPacks (passage-based), student quiz mode, answer analytics.
Full 50-item roadmap + status: `docs/IMPROVEMENTS.md`. Original build plan: `~/Downloads/SAT Question Engine/PLAN.md` (local, not in repo). Live QA report: `docs/QA_REPORT.md`.

## Known issues / pending (next pickup)
1. **Sympy verifier not deployed.** `verification-service/` (FastAPI) is ready; deploy to Railway/Render (`railway up`), then set `VERIFY_SERVICE_URL` on Netlify for faithful symbolic re-solve. Today only JS structural verification runs.
2. **AI context images** for word-problem scenes — deferred (would use an image MCP). Math figures are deterministic SVG and don't need this.
3. **Generation latency** — large batches are chunked; very large requests still take time (≈15-25s per 3 items). Consider a background-job + polling pattern if scaling.
4. Minor: the model occasionally wraps a plain number in `$...$` (renders italic); R&W is now forced all-MC in the prompt.

## Conventions
- Single Claude key, usage-metered per org (the SaaS model). Generation runs on Sonnet (cheap tier); reserve top models for judgment.
- Stage commits by file (no `git add -A` in this environment).
