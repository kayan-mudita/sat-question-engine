# Historical context — see README.md for current behavior

# SAT Question Engine — QA Report
**Date:** 2026-06-21  
**Tester:** Claude Code (Playwright MCP)  
**Environment:** https://sat-question-engine.netlify.app  
**Access code used:** <configured-access-code>

---

## Page Status Table

| Page | URL | Renders? | Notes |
|------|-----|----------|-------|
| Login | /login | ✅ Yes | Sign-in form with access-code field renders correctly |
| Generate | /generate | ✅ Yes | All controls present; generation returns error (see below) |
| Library | /library | ✅ Yes | Renders "No saved sets yet." — no runtime errors |
| Dashboard | /dashboard | ✅ Yes | Shows spec coverage counts (19 packs, 4 domains) |
| Account | /account | ✅ Yes | Usage meter renders (0 / 100,000), org/role shown |

---

## Step-by-Step Findings

### Step 1 — Login page (/login)
- ✅ Sign-in form renders with "access code" input and "Continue" button.
- ⚠️ Minor: `favicon.ico` returns 404 (console error). Non-blocking.

### Step 2 — Sign-in flow
- ✅ Typing `<configured-access-code>` and clicking Continue redirects to `/generate` as expected.
- Auth cookie/session set correctly.

### Step 3 — Generate page controls
- ✅ **Subsection dropdown**: 19 options, grouped into 4 `<optgroup>` elements:
  - Advanced Math (3 subsections)
  - Algebra (5 subsections)
  - Geometry and Trigonometry (4 subsections)
  - Problem-Solving and Data Analysis (7 subsections)
- ✅ **How many** slider present (default: 10)
- ✅ **MC% / grid-in** slider present (default: 70% MC · 30% grid-in)
- ✅ **Easy/Hard** difficulty sliders present (Easy 25%, Hard 25%, Medium auto = 50%)
- ✅ **Generate** button present

### Step 4 — Generate (no API key)
- **Expected behavior:** error message "Server missing ANTHROPIC_API_KEY"
- **Actual behavior:** 
  - API endpoint `/api/generate` returns HTTP **504 Gateway Timeout** (HTML response)
  - Client-side error display shows: `Unexpected token '<', "<HTML> <HE"... is not valid JSON`
  - UI does NOT crash — button resets to "Generate", error message shown inline in the control panel
- **Classification:** The UI handles the failure gracefully (no crash, no blank screen), but the error message exposed to the user is a raw JSON parse error string rather than a friendly server-side error message. This is a **real bug** (see Bugs section).

### Step 5 — Library / Dashboard / Account
- ✅ **/library**: Renders, no console errors. Shows "No saved sets yet." with "Dashboard →" link.
- ✅ **/dashboard**: Renders spec coverage by domain, stat tiles (spec packs: 19, total runs: 0, monthly items: 0), recent runs section. No console errors.
- ✅ **/account**: Renders org info (mudita / kayan / owner), usage meter (0 / 100,000), June 2026 period. No console errors.

### Step 6 — Console errors summary
| Page | Console Errors |
|------|----------------|
| /login | 1 — `favicon.ico` 404 (cosmetic) |
| /generate (load) | 0 |
| /generate (post-generate) | 1 — `/api/generate` 504 (expected no-API-key condition) |
| /library | 0 |
| /dashboard | 0 |
| /account | 0 |

---

## Real Bugs (separate from expected no-API-key error)

### BUG-1: Generate error message shows raw JSON parse exception (medium severity)
- **Where:** `/generate` — error paragraph below Generate button after a failed generation attempt
- **Observed:** `Unexpected token '<', "<HTML> <HE"... is not valid JSON`
- **Root cause:** The Netlify function is returning an HTML 504 page (not JSON). The client does `response.json()` unconditionally and the JSON parse exception message is surfaced directly to the user as the error string.
- **Expected:** A friendly error like "Server error — please try again" or the specific "Server missing ANTHROPIC_API_KEY" message the spec called for.
- **Fix:** In the generate fetch handler, check `response.ok` and `Content-Type` before calling `.json()`. If the response is non-JSON (HTML error page), return a human-readable fallback error string.

### BUG-2: favicon.ico missing (low severity)
- **Where:** All pages
- **Observed:** `GET /favicon.ico` → 404
- **Fix:** Add a `favicon.ico` (or `favicon.png`) to `/public/`.

### BUG-3: /dashboard and /account not in main nav (low severity / potential UX gap)
- **Where:** Nav bar across all pages
- **Observed:** Nav only shows "Generate" and "Library". Dashboard and Account are reachable only by direct URL or via the "Dashboard →" link inside Library.
- **Impact:** Discoverability issue — users cannot easily find their usage meter or spec coverage stats.
- **Note:** May be intentional design; flagging for review.

---

## Summary

The app is **functionally solid** across all tested pages. Login, auth redirect, control panel rendering, and all info pages (Library/Dashboard/Account) work correctly with no runtime crashes or uncaught JS errors. The 19-subsection dropdown is correctly domain-grouped via `<optgroup>`. The only meaningful bug is BUG-1: the generation error-handling path exposes a raw JSON parse exception string to the user instead of a clean error message — the UI stays alive but the message is confusing. BUG-2 (favicon) and BUG-3 (nav discoverability) are minor.
