"use client";
import { useEffect, useMemo, useState, useRef } from "react";
import { QuestionCard, type CardActions } from "@/components/QuestionCard";
import { SubsectionPicker } from "@/components/SubsectionPicker";
import { QuestionSkeleton } from "@/components/Skeleton";
import { toast } from "@/components/Toast";
import type { Item, Tier, Format } from "@/lib/specpack";
import { figureCapable } from "@/lib/figure-capable";
import { hasHardConstraint, type GenConstraints } from "@/lib/constraints";
import { generationPlan, type GenerationSlot } from "@/lib/generation-plan";
import { invalidateVerification } from "@/lib/item-validation";
import { MultiSelect } from "@/components/MultiSelect";
import { supportsSourcePassages } from "@/lib/rw-source";

interface Preset { id: string; name: string; subsection_id?: string; count: number; mc: number; easy: number; hard: number; }

interface SpecMeta { id: string; subsection: string; domain: string; test: string; status: string; }

type Subject = "Math" | "Reading and Writing";

const PRESETS: { name: string; mc: number; easy: number; hard: number; count: number }[] = [
  { name: "Balanced 10", mc: 70, easy: 25, hard: 25, count: 10 },
  { name: "Hard drill 8", mc: 60, easy: 0, hard: 60, count: 8 },
  { name: "Warm-up 6", mc: 80, easy: 60, hard: 0, count: 6 },
  { name: "Grid-in focus", mc: 20, easy: 20, hard: 30, count: 8 },
];

const domainColor: Record<string, string> = {
  Algebra: "text-accent", "Advanced Math": "text-accent2",
  "Geometry and Trigonometry": "text-ok", "Problem-Solving and Data Analysis": "text-warn",
  "Craft and Structure": "text-cyan-400", "Information and Ideas": "text-fuchsia-400",
  "Expression of Ideas": "text-lime-400", "Standard English Conventions": "text-rose-400",
};

export default function GeneratePage() {
  const [specs, setSpecs] = useState<SpecMeta[]>([]);
  const [subject, setSubject] = useState<Subject>("Math");
  const [sel, setSel] = useState("");
  const [count, setCount] = useState(10);
  const [mc, setMc] = useState(70);
  const [easy, setEasy] = useState(25);
  const [hard, setHard] = useState(25);
  const [showAnswers, setShowAnswers] = useState(true);
  // Attribute filters
  const [requireFigure, setRequireFigure] = useState(false);
  const [formatFilter, setFormatFilter] = useState<Set<Format>>(new Set());
  const [tierFilter, setTierFilter] = useState<Set<Tier>>(new Set());
  const [typeFilter, setTypeFilter] = useState<Set<string>>(new Set());
  const [keyword, setKeyword] = useState("");
  const [typeTags, setTypeTags] = useState<{ tag: string; definition: string }[]>([]);
  const [source, setSource] = useState<"original" | "public-domain">("original");
  const [items, setItems] = useState<Item[]>([]);
  const [starred, setStarred] = useState<Set<string>>(new Set());
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);
  useEffect(() => () => controllerRef.current?.abort(), []);
  const [err, setErr] = useState("");
  const [progress, setProgress] = useState("");
  const [meta, setMeta] = useState<{ passed: number; total: number; subsection: string } | null>(null);
  const [savedPresets, setSavedPresets] = useState<Preset[]>([]);

  useEffect(() => {
    fetch("/api/specs").then((r) => r.json()).then((d) => {
      setSpecs(d.specs || []);
      if (d.specs?.[0]) setSel(d.specs[0].id);
    });
    fetch("/api/presets").then((r) => r.json()).then((d) => setSavedPresets(d.presets || [])).catch(() => {});
  }, []);

  async function savePreset() {
    const name = prompt("Preset name:", `${selMeta?.subsection || "Custom"} ${count}Q`);
    if (!name) return;
    const p: Preset = { id: "", name, subsection_id: sel, count, mc, easy, hard };
    const r = await fetch("/api/presets", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
    if (r.ok) { const d = await r.json(); setSavedPresets((prev) => [...prev, d.preset || { ...p, id: String(Date.now()) }]); toast("Preset saved", "ok"); }
    else toast("Couldn't save preset", "err");
  }

  function applyPreset(p: { mc: number; easy: number; hard: number; count: number; subsection_id?: string }) {
    setMc(p.mc); setEasy(p.easy); setHard(p.hard); setCount(p.count);
    if (p.subsection_id) setSel(p.subsection_id);
  }

  const medium = Math.max(0, 100 - easy - hard);
  const selMeta = specs.find((s) => s.id === sel);
  // Subject toggle (Math vs Reading and Writing) narrows the picker first; then the
  // "Has image" filter (if on) keeps only subsections that can produce figures.
  const subjectSpecs = useMemo(() => specs.filter((s) => s.test === subject), [specs, subject]);
  const visibleSpecs = useMemo(
    () => (requireFigure ? subjectSpecs.filter(figureCapable) : subjectSpecs),
    [subjectSpecs, requireFigure],
  );

  // Keep the selection valid: whenever the visible set changes (subject switch or the
  // image filter), snap to the first available subsection if the current one dropped out.
  useEffect(() => {
    if (sel && !visibleSpecs.some((s) => s.id === sel)) {
      setSel(visibleSpecs[0]?.id ?? "");
    }
  }, [visibleSpecs, sel]);

  // Load the selected subsection's item types for the type filter; reset on change.
  useEffect(() => {
    setTypeFilter(new Set());
    setTypeTags([]);
    if (!sel) return;
    fetch(`/api/specs?id=${encodeURIComponent(sel)}`)
      .then((r) => r.json())
      .then((d) => setTypeTags(d.type_tags || []))
      .catch(() => setTypeTags([]));
  }, [sel]);

  // Assemble the active attribute filters into a GenConstraints object.
  const constraints = useMemo<GenConstraints | undefined>(() => {
    const c: GenConstraints = {};
    if (requireFigure) c.figure = "required";
    if (formatFilter.size) c.formats = [...formatFilter];
    if (tierFilter.size) c.tiers = [...tierFilter];
    if (typeFilter.size) c.type_tags = [...typeFilter];
    if (keyword.trim()) c.keyword = keyword.trim();
    return Object.keys(c).length ? c : undefined;
  }, [requireFigure, formatFilter, tierFilter, typeFilter, keyword]);

  const filtersActive = hasHardConstraint(constraints) || !!constraints?.keyword;

  // Real public-domain passages are only available for certain R&W subsections.
  const sourceEligible = !!sel && supportsSourcePassages(sel);
  useEffect(() => { if (!sourceEligible && source !== "original") setSource("original"); }, [sourceEligible, source]);

  async function generateChunk(
    want: number,
    avoidTopics: string[],
    diversitySeed: number,
    slot: GenerationSlot,
    requestId: string,
    signal: AbortSignal,
  ): Promise<{ items: Item[]; subsection: string; error?: string; shortfall?: boolean; retryable?: boolean }> {
    const r = await fetch("/api/generate", {
      method: "POST", headers: { "content-type": "application/json", "idempotency-key": requestId }, signal,
      body: JSON.stringify({
        subsection_id: sel, count: want, mc_pct: mc, difficulty_mix: { easy, medium, hard },
        avoid_topics: avoidTopics, diversity_seed: diversitySeed,
        constraints: { ...constraints, tiers: [slot.tier], formats: [slot.format] }, source,
      }),
    });
    const text = await r.text();
    const line = text.trim().split("\n").map((l) => l.trim()).filter(Boolean).pop() || "";
    let d: any;
    try { d = JSON.parse(line); }
    catch {
      // A 200 with no JSON body means the serverless function was killed mid-stream
      // (execution timeout) after the keepalive headers were already sent. Treat these
      // — and 504s — as transient so the caller can retry the chunk.
      const timedOut = r.status === 504 || (r.ok && !line);
      return { items: [], subsection: "", error: timedOut ? "Generation timed out — try again." : `Server error (${r.status})`, retryable: timedOut };
    }
    if (d.ok === false || d.error) return { items: [], subsection: "", error: d.error || "failed", retryable: !!d.retryable };
    return { items: d.items || [], subsection: d.subsection, shortfall: !!d.shortfall };
  }

  async function generate() {
    setLoading(true); setErr(""); setItems([]); setMeta(null); setProgress("");
    const controller = new AbortController();
    controllerRef.current = controller;
    const plan = generationPlan(count, { easy, medium, hard }, mc, selMeta?.test === "Reading and Writing", constraints); setStarred(new Set());
    // One item per request keeps each serverless call well under the platform's ~26s
    // execution limit (2-item hard-math chunks were still ~24-28s and getting killed).
    const CHUNK = 1;
    let all: Item[] = [];
    let subsection = "";
    // Topics produced so far this run, fed forward to each subsequent chunk so passages
    // stay distinct across the whole batch (each chunk is its own stateless LLM call).
    const usedTopics: string[] = [];
    const runSeed = Math.floor(Math.random() * 1e9);
    let anyShortfall = false;
    try {
      let remaining = count;
      let chunkIdx = 0;
      // Cap total requests: some subsections drop-and-regenerate invalid items server-side
      // and return fewer than asked, so we re-request — but never loop unbounded.
      let guard = 0;
      const maxRequests = count * 4 + 6;
      while (remaining > 0 && guard < maxRequests) {
        if (controller.signal.aborted) break;
        guard += 1;
        const want = Math.min(CHUNK, remaining);
        setProgress(`Generating ${all.length + 1}–${Math.min(count, all.length + want)} of ${count}…`);
        // Vary the seed per chunk so different chunks foreground different topic domains.
        const requestId = crypto.randomUUID();
        const slot = plan[all.length];
        let res = await generateChunk(want, usedTopics, runSeed + chunkIdx * 101, slot, requestId, controller.signal);
        // One automatic retry if the chunk timed out mid-stream — these are transient.
        if (res.retryable && !controller.signal.aborted) {
          setProgress(`Retrying ${all.length + 1} of ${count}…`);
          res = await generateChunk(want, usedTopics, runSeed + chunkIdx * 101, slot, requestId, controller.signal);
        }
        if (res.error) { setErr(`${all.length} of ${count} generated. ${res.error}`); break; }
        subsection = res.subsection || subsection;
        const base = all.length;
        res.items.forEach((it, i) => (it.item_id = `${(it.item_id.split("-")[0] || "ITEM")}-${String(base + i + 1).padStart(3, "0")}`));
        res.items.forEach((it) => { if (it.topic) usedTopics.push(it.topic); });
        all = [...all, ...res.items];
        setItems([...all]);
        if (res.shortfall) anyShortfall = true;
        // Only count what actually came back, so a dropped (invalid) item is re-requested.
        remaining -= res.items.length;
        chunkIdx += 1;
      }
      if (all.length) setMeta({ passed: all.filter((it) => it.qa?.verification === "confirmed").length, total: all.length, subsection });
      if (filtersActive && (anyShortfall || all.length < count)) {
        toast(`Only ${all.length} of ${count} questions matched your filters for this subsection — loosen the filters or try another subsection.`, "err");
      } else if (source === "public-domain" && anyShortfall) {
        toast(`The public-domain corpus had fewer distinct passages than requested, so some may repeat.`, "err");
      }
    } catch (e: any) { if (!controller.signal.aborted) setErr(e.message); }
    finally { setLoading(false); setProgress(""); }
  }

  function setBusy(id: string, on: boolean) {
    setBusyIds((prev) => { const n = new Set(prev); on ? n.add(id) : n.delete(id); return n; });
  }

  async function regenItem(it: Item, opts: { nudge?: "harder" | "easier" | "variant" } = {}) {
    setBusy(it.item_id, true);
    try {
      const r = await fetch("/api/generate/item", {
        method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify({ subsection_id: sel, tier: it.tier, type_tag: it.type_tag, nudge: opts.nudge, like: opts.nudge === "variant" ? it : undefined }),
      });
      const d = await r.json();
      if (d.item) {
        const fresh: Item = { ...d.item, item_id: it.item_id };
        if (opts.nudge === "variant") {
          setItems((prev) => { const i = prev.findIndex((x) => x.item_id === it.item_id); const copy = [...prev]; copy.splice(i + 1, 0, { ...d.item, item_id: `${it.item_id}v` }); return renumber(copy); });
        } else {
          setItems((prev) => prev.map((x) => (x.item_id === it.item_id ? fresh : x)));
        }
      } else setErr(d.error || "regenerate failed");
    } finally { setBusy(it.item_id, false); }
  }

  function renumber(list: Item[]): Item[] {
    return list.map((it, i) => ({ ...it, item_id: `${(it.item_id.split("-")[0] || "ITEM")}-${String(i + 1).padStart(3, "0")}` }));
  }

  const actions = (it: Item): CardActions => ({
    busy: busyIds.has(it.item_id),
    starred: starred.has(it.item_id),
    onToggleStar: (x) => setStarred((p) => { const n = new Set(p); n.has(x.item_id) ? n.delete(x.item_id) : n.add(x.item_id); return n; }),
    onRegenerate: (x) => regenItem(x),
    onVariant: (x) => regenItem(x, { nudge: "variant" }),
    onNudge: (x, dir) => regenItem(x, { nudge: dir }),
    onDelete: (x) => setItems((p) => renumber(p.filter((y) => y.item_id !== x.item_id))),
    onEdit: (x, patch) => setItems((p) => p.map((y) => (y.item_id === x.item_id ? invalidateVerification({ ...y, ...patch }) : y))),
  });

  const shown = useMemo(() => (starred.size ? items.filter((i) => starred.has(i.item_id)) : items), [items, starred]);

  async function saveBank() {
    const toSave = starred.size ? items.filter((i) => starred.has(i.item_id)) : items;
    const name = prompt("Name this set:", `${meta?.subsection} — ${new Date().toLocaleDateString()}`);
    if (!name) return;
    const r = await fetch("/api/banks", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, subsection_id: sel, items: toSave, params: { count, mc, easy, medium, hard } }),
    });
    toast(r.ok ? `Saved ${toSave.length} to Library` : "Save failed", r.ok ? "ok" : "err");
  }

  function openWorksheet(edition: "student" | "teacher" | "key") {
    const toUse = starred.size ? items.filter((i) => starred.has(i.item_id)) : items;
    sessionStorage.setItem("worksheet_items", JSON.stringify({ items: toUse, subsection: meta?.subsection || selMeta?.subsection || "Practice set" }));
    window.open(`/worksheet?src=session&edition=${edition}`, "_blank");
  }

  function exportFile(fmt: "xlsx" | "csv") {
    const toExport = starred.size ? items.filter((i) => starred.has(i.item_id)) : items;
    fetch("/api/export", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ items: toExport, format: fmt, subsection: meta?.subsection }),
    }).then(async (r) => {
      if (!r.ok) { toast(`${fmt} export failed`, "err"); return; }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = `${sel}.${fmt}`; a.click();
      URL.revokeObjectURL(url);
      toast(`Exported ${fmt}`, "ok");
    });
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-6">
      <aside className="card p-4 h-fit lg:sticky lg:top-4 space-y-4">
        <div>
          <label className="label">Subject</label>
          <div className="flex gap-1">
            {(["Math", "Reading and Writing"] as const).map((subj) => (
              <button
                key={subj}
                type="button"
                aria-pressed={subject === subj}
                className={`btn-ghost text-xs flex-1 ${subject === subj ? "bg-accent/20 text-accent" : ""}`}
                onClick={() => setSubject(subj)}
              >{subj === "Reading and Writing" ? "Reading & Writing" : "Math"}</button>
            ))}
          </div>
        </div>

        <div>
          <label className="label">Subsection</label>
          <SubsectionPicker specs={visibleSpecs} value={sel} onChange={setSel} />
          {selMeta && <p className={`text-xs mt-1 ${domainColor[selMeta.domain] ?? "text-gray-500"}`}>{selMeta.domain}</p>}
        </div>

        <div className="border-t border-line pt-3 space-y-3">
          <div className="flex items-center justify-between">
            <label className="label !mb-0">Filters {filtersActive && <span className="text-accent text-xs">· active</span>}</label>
            {filtersActive && (
              <button
                className="text-xs text-gray-500 hover:text-white"
                onClick={() => { setRequireFigure(false); setFormatFilter(new Set()); setTierFilter(new Set()); setTypeFilter(new Set()); setKeyword(""); }}
              >clear all</button>
            )}
          </div>

          {/* Passage source (R&W only) */}
          {sourceEligible && (
            <div>
              <div className="text-xs text-gray-400 mb-1">Passage source</div>
              <div className="flex gap-1">
                {([["original", "AI original"], ["public-domain", "Public-domain"]] as const).map(([v, lbl]) => (
                  <button
                    key={v}
                    className={`btn-ghost text-xs flex-1 ${source === v ? "bg-accent/20 text-accent" : ""}`}
                    onClick={() => setSource(v)}
                  >{lbl}</button>
                ))}
              </div>
              {source === "public-domain" && (
                <p className="text-xs text-gray-500 mt-1">Questions are built on real public-domain texts (Gutenberg, founding documents), with attribution.</p>
              )}
            </div>
          )}

          {/* Has image */}
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input type="checkbox" className="accent-accent" checked={requireFigure} onChange={(e) => setRequireFigure(e.target.checked)} />
            <span className="text-sm">Has image (figure required)</span>
          </label>
          {requireFigure && <p className="text-xs text-gray-500 -mt-1">Only figure-capable subsections are shown.</p>}

          <MultiSelect<Format>
            label="Format"
            options={[{ value: "MC", label: "Multiple choice" }, { value: "SPR", label: "Grid-in (SPR)" }]}
            selected={formatFilter}
            onChange={setFormatFilter}
          />

          <MultiSelect<Tier>
            label={tierFilter.size ? "Difficulty (overrides mix)" : "Difficulty"}
            options={[{ value: "Easy", label: "Easy" }, { value: "Medium", label: "Medium" }, { value: "Hard", label: "Hard" }]}
            selected={tierFilter}
            onChange={setTierFilter}
          />

          {typeTags.length > 0 && (
            <MultiSelect
              label="Item types"
              options={typeTags.map((t) => ({ value: t.tag, label: t.tag, title: t.definition }))}
              selected={typeFilter}
              onChange={setTypeFilter}
            />
          )}

          {/* Keyword / topic */}
          <div>
            <div className="text-xs text-gray-400 mb-1">Topic / keyword</div>
            <input
              className="input text-sm"
              placeholder="e.g. basketball, climate, geometry…"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label className="label">Presets</label>
            <button className="text-xs text-gray-500 hover:text-white" onClick={savePreset}>+ save</button>
          </div>
          <div className="flex flex-wrap gap-1">
            {PRESETS.map((p) => (
              <button key={p.name} className="btn-ghost text-xs" onClick={() => applyPreset(p)}>{p.name}</button>
            ))}
            {savedPresets.map((p) => (
              <button key={p.id} className="btn-ghost text-xs text-accent" onClick={() => applyPreset(p)} title={p.subsection_id}>{p.name}</button>
            ))}
          </div>
        </div>

        <div>
          <label className="label">How many ({count})</label>
          <input type="range" min={1} max={30} value={count} onChange={(e) => setCount(+e.target.value)} className="w-full" />
        </div>
        <div>
          <label className="label">Multiple choice {mc}% · {100 - mc}% grid-in</label>
          <input type="range" min={0} max={100} step={5} value={mc} onChange={(e) => setMc(+e.target.value)} className="w-full" />
        </div>
        <div className="space-y-2">
          <label className="label">Difficulty mix</label>
          <div className="text-xs text-gray-400">Easy {easy}%</div>
          <input type="range" min={0} max={100} step={5} value={easy} onChange={(e) => setEasy(Math.min(+e.target.value, 100 - hard))} className="w-full accent-green-500" />
          <div className="text-xs text-gray-400">Hard {hard}%</div>
          <input type="range" min={0} max={100} step={5} value={hard} onChange={(e) => setHard(Math.min(+e.target.value, 100 - easy))} className="w-full accent-red-500" />
          <div className="text-xs text-gray-500">Medium auto = {medium}%</div>
        </div>

        {!loading ? (
          <button className="btn-primary w-full" disabled={!sel} onClick={generate}>Generate</button>
        ) : (
          <button className="btn-ghost w-full" onClick={() => controllerRef.current?.abort()}>Stop</button>
        )}
        {loading && progress && <p className="text-gray-400 text-xs">{progress}</p>}
        {err && <p className="text-bad text-xs">{err}</p>}
      </aside>

      <section>
        {(meta || loading) && (
          <div className="flex flex-wrap items-center gap-3 mb-4 sticky top-0 z-10 bg-ink/80 backdrop-blur py-2">
            <h2 className="font-semibold">{meta?.subsection || selMeta?.subsection}</h2>
            {meta && <span className="pill bg-ok/15 text-ok">{items.filter((it) => it.qa?.verification === "confirmed").length}/{items.length} answer-confirmed</span>}
            {items.some((it) => it.qa?.from_bank) && (
              <span className="pill bg-brass/15 text-brass">{items.filter((it) => it.qa?.from_bank).length} instant from bank</span>
            )}
            {starred.size > 0 && <span className="pill bg-accent/15 text-accent">{starred.size} kept</span>}
            <label className="text-xs text-gray-400 flex items-center gap-1 ml-auto">
              <input type="checkbox" checked={showAnswers} onChange={(e) => setShowAnswers(e.target.checked)} /> answer key
            </label>
            <button className="btn-ghost" disabled={!items.length} onClick={saveBank}>Save{starred.size ? ` (${starred.size})` : ""}</button>
            <button className="btn-ghost" disabled={!items.length} onClick={() => openWorksheet("student")}>Worksheet</button>
            <button className="btn-ghost" disabled={!items.length} onClick={() => openWorksheet("teacher")}>Teacher PDF</button>
            <button className="btn-ghost" disabled={!items.length} onClick={() => exportFile("xlsx")}>xlsx</button>
            <button className="btn-ghost" disabled={!items.length} onClick={() => exportFile("csv")}>csv</button>
          </div>
        )}

        {!items.length && !loading && (
          <div className="card p-10 text-center text-gray-400 space-y-3">
            <div className="text-lg">Generate test-faithful SAT questions</div>
            <p className="text-sm text-gray-500 max-w-md mx-auto">
              Pick a subsection and a preset, then Generate. Math renders properly, geometry and data questions come with real figures. Star the keepers, regenerate the rest, save to your Library, export to a worksheet.
            </p>
          </div>
        )}

        <div className="space-y-3">
          {shown.map((it, i) => <QuestionCard key={it.item_id} item={it} index={i} showAnswer={showAnswers} actions={actions(it)} />)}
          {loading && <QuestionSkeleton />}
        </div>
      </section>
    </div>
  );
}
