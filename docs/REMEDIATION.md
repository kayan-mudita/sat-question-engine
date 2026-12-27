# Security and correctness remediation

This branch removes executable figure expressions, public fallback auth credentials, and unsigned webhook acceptance. It adds live entitlement refresh, conditional quota/pool/provisioning updates, explicit verification outcomes, regression tests, correct batch allocation/cancellation, complete data exports, and restricted shared quizzes.

## Compatibility and rollout

- Existing explicitly configured access codes still work. `AUTH_SECRET` must already contain at least 32 characters; absent/short values fail closed. No production environment settings are changed by this branch.
- Stripe signup is disabled unless both required secrets exist. Only signed webhooks provision accounts; the success page waits for provisioning and never writes during GET.
- Prior JWTs can refresh through current seeded accounts or matching active billing records. Canceled customers lose access on the next protected request.
- Existing banks remain readable. Old QA booleans are not displayed as current answer confirmations. Editing/saving recomputes local verification and clears unsupported claims.
- Old pool entries are not trusted under the new verifier version. Withdrawals discard their index entries rather than serve them as confirmed.
- A separate retry budget also bounds provider attempts when every output is rejected. Pending quota reservations protect against duplicate spending when a worker terminates. They are visible under the monthly `usage` record; reconciliation of unknown outcomes is an operator task, not an automatic refund. Result replay repairs interrupted settlement.
- Quiz links are bearer links limited to a saved bank revision, expire after seven days, and stop working if that set is overwritten/deleted. A submitted attempt reveals answers for practice; this is not a proctored assessment system.
- Data exports preserve diagrams as JSON. Use worksheets for visually rendered diagrams. Teacher exports include keys; student exports do not.

## Release verification

1. Run `npm ci`, `npm test`, `npm run typecheck`, and `npm run build`.
2. Confirm the intended Netlify site/account explicitly; never rely on an inherited CLI site link.
3. Inspect required configuration presence/length without printing values. Do not change production settings as part of this rollout.
4. Deploy the tested revision, then check health, login, public signup, unauthenticated API denial, and quiz links. Test billing in Stripe test mode only; never manufacture live payments.

The current branch does not claim universal answer correctness, empirically calibrated difficulty, or transactional behavior across Stripe and Blobs. It makes uncertainty explicit and uses replay/conditional writes for the concrete race windows identified in the review.
