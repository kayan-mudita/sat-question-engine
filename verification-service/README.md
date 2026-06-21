# SAT Verification Microservice

Stateless Python microservice that checks generated SAT items for correctness per the §11 verification protocol.

## Endpoints

| Method | Path      | Body / Response |
|--------|-----------|-----------------|
| POST   | `/verify` | `{"items": [Item, ...]}` → `{"results": [{"item_id", "pass", "notes"}]}` |
| GET    | `/health` | `{"ok": true}` |

### Item shape
```json
{
  "item_id": "LEOV-001",
  "type_tag": "solve-basic",
  "format": "MC",
  "tier": "Easy",
  "stem": "What value of x satisfies 8x = 88?",
  "options": {"A": "9", "B": "11", "C": "70", "D": "88"},
  "key": "B",
  "spr_accepted_forms": null,
  "qa": {
    "distractor_archetypes": {"PU": "...", "OO": "...", "OC": "..."}
  }
}
```

## What `/verify` checks

1. **Symbolic re-solve** — Uses SymPy to independently parse linear equations from the stem and verify the stated key. Skips gracefully with a `symbolic-skip:` note for geometry figures, tables, and interpretation items.
2. **MC structural** — Exactly 4 distinct options A–D present; key is a valid letter; numeric options in monotone order.
3. **SPR griddability** — ≤5 chars (≤6 if negative); no `,`/`$`/`%`/space/mixed numbers; parseable as int, fraction, or decimal.
4. **find-expression PU trap** — `qa.distractor_archetypes` must contain a `"PU"` key.

A `"pass": false` result means at least one hard failure was detected. `notes` lists every finding (failures and informational).

## Local setup

```bash
cd /Users/kayan-work-mac/sat-question-engine/verification-service
python3 -m venv .venv
.venv/bin/pip install -q -r requirements.txt
# Run self-test and start server:
.venv/bin/python app.py
```

The self-test prints results for 3 sample items (TEST-001 and TEST-002 should pass; TEST-003 is a deliberate key-mismatch and should fail). The server then listens on http://localhost:8000.

## Deploy: Railway (recommended)

```bash
# One-time: install Railway CLI
npm install -g @railway/cli
railway login

# From verification-service/ directory:
railway init          # name your project e.g. "sat-verify"
railway up            # builds Dockerfile, deploys

# Get your URL:
railway domain        # e.g. sat-verify.up.railway.app
```

## Deploy: Render

1. Push this folder to a GitHub repo (or the mono-repo with root set to `verification-service/`).
2. In Render → New → Web Service → connect repo.
3. Set **Root Directory** to `verification-service` (if deploying from the parent repo).
4. Render picks up `render.yaml` automatically.
5. The service URL is shown in the Render dashboard.

## Env var the Next app needs

```
VERIFY_SERVICE_URL=https://sat-verify.up.railway.app
```

Add this to your Next.js `.env.local` (or Vercel / Netlify env):

```bash
VERIFY_SERVICE_URL=https://<your-deployed-url>
```

Then call it from your API route:

```ts
const res = await fetch(`${process.env.VERIFY_SERVICE_URL}/verify`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ items }),
});
const { results } = await res.json();
```
