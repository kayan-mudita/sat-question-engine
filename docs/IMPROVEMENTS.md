# SAT Question Engine — 50 Improvements (v2)

QA verdict (live, 2026-06-21): functional but rudimentary. Stems are plain text — no rendered math, no figures — fatal for a question product. Generation times out. Generate/Library/Dashboard are disjointed. Below: 50 changes, grouped, priority-ordered. ★ = headline (build first).

## A. Content fidelity — questions must look like real SAT
1. ★ **Math notation rendering (KaTeX)** — render fractions, exponents, radicals, inequalities, function notation in every stem/option/rationale. Generation emits LaTeX in `$...$`.
2. ★ **Figure/diagram system** — items carry a structured `figure` spec; a deterministic SVG renderer draws it (correctness > AI images for math).
3. ★ **Geometry figures** — triangles, circles, angles, parallel lines/transversals, coordinate planes, 3-D solids from a coordinate/primitive spec.
4. ★ **Function graphs** — plot lines/parabolas/exponentials/abs-value from an expression; grid, axes, intercepts.
5. ★ **Data displays** — scatterplots (+ line/curve of best fit), dot plots, histograms, box plots, bar charts.
6. ★ **Two-way & data tables** — render probability two-way tables and data tables as real HTML tables in the stem.
7. **AI context images (optional)** — for word-problem scenes, generate an illustrative image via image MCP; off by default, toggle per set.
8. **Figure in answer options** — support figures as MC options (e.g. "which graph?").
9. **Units & currency formatting** — proper $, %, commas in stems; never in grid keys (already a rule — enforce in render).
10. **Accessibility alt-text** — every figure gets a text description for screen readers + print fallback.

## B. Generation reliability & speed
11. ★ **Stream items one-by-one (SSE)** — server generates per-item (or pairs), flushes each as it's ready; client renders live. Kills the whole-batch timeout.
12. ★ **Per-item timeout + auto-retry** — a slow/failed item retries once, then is skipped with a visible note; batch never dies.
13. **Progress bar with live count** — "4 of 10 generated, 3 verified".
14. **Cancel/stop button** mid-generation.
15. **Cheaper/faster model toggle** — Haiku for drafts, Sonnet for final (cost + speed control).
16. **Cache identical requests** briefly to avoid duplicate spend.
17. **Token/cost estimate** shown before generating.

## C. Per-item interaction (Generate page)
18. ★ **Regenerate single item** (keep the rest).
19. ★ **Edit item inline** — fix a stem/option/key by hand; re-verify.
20. **Delete / keep (star) per item**; build a set from keepers.
21. **Drag to reorder** items.
22. **Duplicate an item** as a starting point.
23. **Difficulty re-roll** — "make this one harder/easier".
24. **Variant generator** — "5 more like this one" (same shell, new numbers).
25. **Flag/report** an item with a reason (feeds spec tuning).

## D. UX cohesion & visual design
26. ★ **Redesign Generate layout** — results fill the dead space; sticky toolbar; card grid; brand the empty state with examples.
27. ★ **Unify the three pages** — shared header tabs, consistent cards, breadcrumb, and a clear path Generate→Save→Library→Edit.
28. **Friendly names everywhere** — show subsection titles, not slugs (dashboard runs show `alg-linear-eq-one-var`).
29. **Loading skeletons** instead of "Generating…".
30. **Subsection picker upgrade** — searchable, grouped, with item-count + sample preview per style.
31. **Domain color-coding** (Algebra/Advanced/Geo/PSDA) across the app.
32. **Light/dark toggle**; polish typography + spacing.
33. **Toasts** for save/export/errors instead of `alert()`.
34. **Keyboard shortcuts** (G generate, S save, ⌘K command palette).
35. **Mobile/tablet responsive** pass.

## E. Output & delivery (tutor value)
36. ★ **Printable worksheet PDF** — clean two-column, figures rendered, header/instructions, page numbers; separate answer-key PDF.
37. **Branded worksheets** — tutor/business name + logo on exports.
38. **Export with worked solutions** (teacher edition) vs student edition.
39. **Google Forms / quiz export** for online assignment.
40. **Per-item QR/links** or a shareable read-only set link.
41. **Bundle multiple sets** into one exam (mixed subsections, section timing).

## F. Product / capability depth
42. ★ **Full-length / mixed practice builder** — assemble a module across subsections to the real test blueprint.
43. **Standards/skill tagging** + filter (College Board domain/skill codes).
44. **Reading & Writing subsections** (wave 2) — passage generation + the 4 R&W domains.
45. **Student mode** — take the set as an interactive quiz, auto-scored, with explanations.
46. **Answer analytics** — track which items/skills students miss (per org).
47. **Item bank search & tags** across all saved sets.
48. **Templates/presets** — saved generation configs ("Hard Algebra drill, 15Q").
49. **Duplicate detection / freshness** — avoid near-identical stems within a set.
50. **Org admin** — manage access codes, seats, usage, branding from the UI.

## Build order (waves)
- **Wave 1 (headline):** 1,2,3,4,5,6 (notation+figures), 11,12,13 (streaming), 18,19,20 (per-item), 26,27,28 (UX). Deploy + re-QA.
- **Wave 2:** 36–41 (delivery/worksheets), 30–35 (polish), 42,48 (builder/presets).
- **Wave 3:** 44 (R&W), 45,46 (student mode/analytics), 7 (AI images), remainder.
