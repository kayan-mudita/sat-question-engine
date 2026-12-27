# Setwise | SAT Question Engine

Setwise provides independent SAT practice and optional training plans for students. Parents can sponsor one learner. Tutors can assign practice and prepare lessons. Only the private editor can approve or publish the catalog across 29 SAT skills.

## Customer journey

1. Visitors at `/` can try a Math or Reading & Writing question and compare monthly plans. Plan selection carries through email verification.
2. `/signup` and `/login` use a single-use six-digit code. A verified email grants access to `/plans` only. Existing access codes still work from Sign in. A code-based organization is never claimed automatically by matching an email.
3. The server creates Stripe Checkout for the verified identity. Closing Checkout or signing in again preserves the pending order. A signed payment webhook and active subscription are required for a new workspace. The return page polls for membership and issues a separate session cookie.
4. New orders carry the buyer type into the verified customer record. New tutor and parent accounts complete role-specific onboarding, then open `/tutor` or `/family`. Direct students open `/learn`. `/coach` redirects to the appropriate dashboard. Earlier paid accounts without a buyer field remain personal accounts.
5. In the local prototype a tutor uses Pro (10 learner places) or Studio (30), a family uses Starter (one learner), and a direct student uses Starter. These are proposed allocations. Stripe amounts are unchanged.
6. Sponsors add a nickname and privately give the learner a single-use `/join` link. The URL fragment holds the invitation. Only its digest is stored. Links expire after seven days. Reissuing a link replaces unused invitations. Removing a learner or ending the subscription invalidates learner access on subsequent requests. A learner signing out needs a fresh invitation.
7. Sponsors assign checks, drills and full-length tests. Each assignment creates a single attempt when the learner starts. The sponsor sees completed assignment scores and skill counts. Separate student-created attempts, notes and reflections stay out of the sponsor view. Tutors can prepare follow-ups and edit a family update for manual copying.
8. Learners set their first name, preparation experience, familiarity, study time, optional date and target at `/onboarding`. They can choose a full diagnostic, topic drill or eight-question sampler. An optional training plan schedules practice days and full-test availability. Today prioritizes active tests and assignments. Public `/students`, `/parents` and `/tutors` pages introduce each customer journey.
9. `/test?id=…` receives only the current module until completion. The server grades saved answers, excludes two pretest items per full module and locks past modules. Every new attempt has a readiness screen. Full practice allows confirmed early submission and early break resumption. Strict timing is optional. Drills and starting checks allow early submission. Closing the tab never pauses a running test.
10. New attempts exclude previously delivered and currently reserved questions by ID and content. Insufficient fresh inventory produces an error. `lib/learning.ts` derives student history by source. Missed skills return after one day. Successful checks on new IDs use 3, 7 and 14 day intervals. Every third session reserves room for unsampled skills while available. Exposure is measured by item ID. Template variants can still be similar.

## Optional official score history

Students can record dated Bluebook practice or official SAT section scores at `/learn?tab=scores`. Totals are calculated from the two section scores. Every entry names its source and author and is marked as entered by the user rather than independently verified. Entries never change Setwise grades or adaptive routing.

Sponsored students explicitly choose whether to share each entry with their parent. Parents see only shared entries and can record scores for their own learner from `/family`. Parent-entered scores are visible to the learner. Each person can edit or delete only their own entries. Tutors have no access to this history. The `official-scores` store is separate from practice attempts.

## Local release limits

The prototype derives progress by reading historical attempts and reconstructs tutor reports on demand. A projected summary index and pagination are required for scale. Enrollment links are bearer credentials. Before serving actual families, add verified recovery, consent and retention controls. Validate commercial seat limits, plan changes, commercially licensed inventory, calibration and service capacity before any release.

## Private editor and CSV handoff

The student and editor areas run in one application with separate authorization and storage. Only a configured seeded owner can open the editor through `/engine`. When `ENGINE_OWNER` is set it restricts editor access to that named owner. Without it, explicitly configured legacy owner accounts retain access. A paying customer cannot author or publish questions. Generate sets at `/generate`, save, then review each item under My sets. A complete skill rubric gives a suggested difficulty. Check the key and any override conditions before assigning a tier. Saving edits resets approvals for that revision.

The `/admin` review desk also generates batches, checks answers and displays question type, difficulty criteria, recorded distractor labels, verification and reference passage length statistics. The editor can approve and publish one saved question directly through the same signed serialization as CSV imports. Missing metadata is shown as missing evidence.

Use **Export vetted CSV** and import the unchanged file at `/publish`. Signed rows protect the approval boundary. Re-importing an ID updates future tests, and previous exports remain valid until the signing key changes. Store these CSVs securely because they contain answer keys. The worksheet, generic exports, quiz links and submission analytics remain available to the editor.

## Adaptive test design

The standard schedule uses two 32-minute Reading and Writing modules, a 10-minute break and two 35-minute Math modules. The [College Board technical manual](https://research.collegeboard.org/media/pdf/Digital%20SAT%20Suite%20of%20Assessments%20Technical%20Manual-FINAL.pdf#page=92) describes the EAP routing method. Each section uses only its own scored first-module responses. `lib/ability.ts` integrates response likelihoods at 101 points from −5 to +5. The MC guessing floor, tier-based item parameters and zero decision point are practice assumptions. These values need calibration on representative responses before making predictive claims. There is no raw percentage switch or official score conversion.

Practice counts include the two unscored questions per module. Each row is easy / medium / hard.

| Section | First | Higher second | Lower second |
| --- | --- | --- | --- |
| Reading and Writing | 7 / 13 / 7 | 4 / 11 / 12 | 12 / 11 / 4 |
| Math | 6 / 10 / 6 | 3 / 9 / 10 | 10 / 9 / 3 |

All branches must be buildable from the selected catalog. Insufficient supply produces an error. Practice includes a local graphing and scientific calculator, plus a separate-window link to the College Board version of Desmos. It does not replicate the full Bluebook software, official scoring or proctoring.

The existing /builder link redirects to the mixed-skill editor. Existing dynamic customers should keep using their access code. Before launch, finish any outstanding legacy Checkouts or arrange a verified manual handoff for those customers. The new success page never reveals workspace credentials from a URL.

## Run and verify

Node 22.12+ and npm are required. Install with `npm ci`.

- `npm run dev`: local Next.js app. Use `netlify dev` for Netlify Blobs integration.
- `npm test`: validate all SpecPacks and run regression tests against production modules and UI flows.
- `npm run typecheck`: TypeScript check.
- `npm run build` / `npm start`: production build / local production server.
- `npm run coverage`: content inventory, not test coverage.

CI runs JavaScript and Python regression tests, type checking, a blocking production build, and HTTP smoke checks against that build. Unit tests use an in-memory store and local substitutes for external providers. Run `npm run test:http` after building for a production-server journey using an isolated local Blobs server. No production credentials are needed.

## Configuration

Set these explicitly in the deployment environment; there are no fallback login codes or signing secrets:

- `AUTH_SECRET`: random signing secret, at least 32 characters.
- `RESEND_API_KEY` and `AUTH_FROM_EMAIL` enable email sign-in. Use an authorized sender for the account. Missing email configuration disables sending.
- `ACCESS_CODES`: optional seeded accounts, `code:org:user:owner|member:monthlyLimit`, comma-separated.
- `ENGINE_OWNER` must match the intended private editor's seeded user name exactly. Use a unique user name.
- `CATALOG_SECRET` signs approved CSV rows and defaults to the session secret when unset.
- `LOCAL_PRACTICE=1` enables a separate sample bank only under Next development mode. The 435 template exercises are uncalibrated.
- `OPENROUTER_API_KEY` is used by editor generation. Student tests are assembled from stored questions.
- `SAT_GEN_MODEL`, `SAT_GEN_TIMEOUT_MS`: optional generation model and timeout.
- `SAT_CHUNK_CAP`: optional per-request cap (1 by default, maximum 3).
- `SAT_RW_JUDGE`, `SAT_RW_JUDGE_MODEL`, `SAT_RW_JUDGE_CONF`: optional R&W judge controls. Grammar judging requires an explicit judge model.
- `VERIFY_SERVICE_URL`: optional Python verifier URL.
- `STRIPE_SECRET_KEY` **and** `STRIPE_WEBHOOK_SECRET`: both required to enable self-serve billing. Webhooks always require signatures.
- `BANK_ADMIN_USERS`: optional comma-separated user identities permitted to fill the shared item pool. Customer owner status alone does not grant this permission.

The Python service uses `verification-service/requirements.txt` and runs with `uvicorn app:app --host 0.0.0.0 --port $PORT`.

## Before accepting payments

Use separate test credentials and storage to check the full sign-in and payment journey. Configure the Stripe customer portal and register `/api/stripe/webhook` for checkout.session.completed, checkout.session.async_payment_succeeded, customer.subscription.created, customer.subscription.updated, customer.subscription.deleted, invoice.paid and invoice.payment_failed. Verify cancellation and resubscription with the same email, plan changes, webhook retries, and the return to the original library. Confirm email delivery and paid generation with the chosen providers. Review the working product name, sender, prices, refund and privacy notices, student data retention and support process before public enrollment.

## Data and verification contracts

Generation goes through `lib/generation.ts`: bounded input validation, safe arithmetic expression parsing, prompt generation, sanitization, and one shared rejection policy. Failed items are dropped; unconfirmed questions remain usable but explicitly require review.

QA distinguishes `confirmed`, `failed`, `unchecked`, and `unavailable`. A successful structural check alone is **not** answer confirmation. Numerical checks abstain when they cannot prove a result. The item pool accepts only confirmed questions from the current verifier version. Editing/importing clears previous QA claims; saving reruns local checks without a paid model call.

The browser allocates difficulty/format targets for the entire batch before issuing single-item requests. Count progress reflects returned items. Stop aborts the current request and prevents subsequent chunks.

Blobs store banks, attempts, org configuration, billing records, pool items, generation results, and monthly quota records. Quotas are reserved with conditional writes before provider work. Reusing a request identifier replays a durable result without charging/generating again. An interrupted worker with an unknown outcome keeps its reservation; operators should inspect pending reservations rather than blindly release them. Completed result writes repair quota settlement on retry.

Pool withdrawals atomically claim IDs before returning questions. Provisioning uses a create-only checkout checkpoint and deterministic org ID; a webhook retry repairs missing mappings. Existing subscriptions are rechecked locally on every protected request. Webhooks retrieve current Stripe subscription state before applying updates.

## Delivery

- Worksheet / Teacher PDF: rendered diagrams and math via browser print.
- XLSX / CSV: complete passages, attribution, and serialized figure data. These are data exports, not rendered-diagram documents. Teacher export is the default; `edition=student` excludes answers and QA.
- My sets → Create quiz link: a seven-day, bank-revision-scoped quiz link. It cannot authorize other app routes. The quiz API withholds answers until submission.

## Release notes

See `docs/REMEDIATION.md` for compatibility notes and deployment checks. Historical handoff/QA documents describe earlier versions and are not current acceptance evidence.
