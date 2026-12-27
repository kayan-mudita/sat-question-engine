# SAT Question Engine

A tutoring authoring application with 29 Math and Reading & Writing SpecPacks. It generates original questions, renders math/figures, saves org-scoped sets, exports worksheets/data, and supports quizzes with answer analytics.

## Run and verify

Node 22.12+ and npm are required. Install with `npm ci`.

- `npm run dev`: local Next.js app. Use `netlify dev` for Netlify Blobs integration.
- `npm test`: validate all SpecPacks and run regression tests against production modules and UI flows.
- `npm run typecheck`: TypeScript check.
- `npm run build` / `npm start`: production build / local production server.
- `npm run coverage`: content inventory, not test coverage.

CI runs JavaScript and Python regression tests, type checking, a blocking production build, and HTTP smoke checks against that build. Tests use an in-memory conditional-write store and mock only external providers; they do not read production credentials or write production data.

## Configuration

Set these explicitly in the deployment environment; there are no fallback login codes or signing secrets:

- `AUTH_SECRET`: random signing secret, at least 32 characters.
- `ACCESS_CODES`: optional seeded accounts, `code:org:user:owner|member:monthlyLimit`, comma-separated.
- `OPENROUTER_API_KEY`: required for generation.
- `SAT_GEN_MODEL`, `SAT_GEN_TIMEOUT_MS`: optional generation model and timeout.
- `SAT_CHUNK_CAP`: optional per-request cap (1 by default, maximum 3).
- `SAT_RW_JUDGE`, `SAT_RW_JUDGE_MODEL`, `SAT_RW_JUDGE_CONF`: optional R&W judge controls. Grammar judging requires an explicit judge model.
- `VERIFY_SERVICE_URL`: optional Python verifier URL.
- `STRIPE_SECRET_KEY` **and** `STRIPE_WEBHOOK_SECRET`: both required to enable self-serve billing. Webhooks always require signatures.
- `BANK_ADMIN_USERS`: optional comma-separated user identities permitted to fill the shared item pool. Customer owner status alone does not grant this permission.

The Python service uses `verification-service/requirements.txt` and runs with `uvicorn app:app --host 0.0.0.0 --port $PORT`.

## Data and verification contracts

Generation goes through `lib/generation.ts`: bounded input validation, safe arithmetic expression parsing, prompt generation, sanitization, and one shared rejection policy. Failed items are dropped; unconfirmed questions remain usable but explicitly require review.

QA distinguishes `confirmed`, `failed`, `unchecked`, and `unavailable`. A successful structural check alone is **not** answer confirmation. Numerical checks abstain when they cannot prove a result. The item pool accepts only confirmed questions from the current verifier version. Editing/importing clears previous QA claims; saving reruns local checks without a paid model call.

The browser allocates difficulty/format targets for the entire batch before issuing single-item requests. Count progress reflects returned items. Stop aborts the current request and prevents subsequent chunks.

Blobs store banks, attempts, org configuration, billing records, pool items, generation results, and monthly quota records. Quotas are reserved with conditional writes before provider work. Reusing a request identifier replays a durable result without charging/generating again. An interrupted worker with an unknown outcome keeps its reservation; operators should inspect pending reservations rather than blindly release them. Completed result writes repair quota settlement on retry.

Pool withdrawals atomically claim IDs before returning questions. Provisioning uses a create-only checkout checkpoint and deterministic org ID; a webhook retry repairs missing mappings. Existing subscriptions are rechecked locally on every protected request. Webhooks retrieve current Stripe subscription state before applying updates.

## Delivery

- Worksheet / Teacher PDF: rendered diagrams and math via browser print.
- XLSX / CSV: complete passages, attribution, and serialized figure data. These are data exports, not rendered-diagram documents. Teacher export is the default; `edition=student` excludes answers and QA.
- Library → Share quiz: a seven-day, bank-revision-scoped quiz link. It cannot authorize other app routes. The quiz API withholds answers until submission.

## Release notes

See `docs/REMEDIATION.md` for compatibility notes and deployment checks. Historical handoff/QA documents describe earlier versions and are not current acceptance evidence.
