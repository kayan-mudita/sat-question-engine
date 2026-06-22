"use client";
import { useEffect, useMemo, useState } from "react";
import { QuestionCard, type CardActions } from "@/components/QuestionCard";
import { SubsectionPicker } from "@/components/SubsectionPicker";
import { QuestionSkeleton } from "@/components/Skeleton";
import { toast } from "@/components/Toast";
import type { Item } from "@/lib/specpack";

interface Preset { id: string; name: string; subsection_id?: string; count: number; mc: number; easy: number; hard: number; }

interface SpecMeta { id: string; subsection: string; domain: string; status: string; }

const PRESETS: { name: string; mc: number; easy: number; hard: number; count: number }[] = [
  { name: "Balanced 10", mc: 70, easy: 25, hard: 25, count: 10 },
  { name: "Hard drill 8", mc: 60, easy: 0, hard: 60, count: 8 },
  { name: "Warm-up 6", mc: 80, easy: 60, hard: 0, count: 6 },
  { name: "Grid-in focus", mc: 20, easy: 20, hard: 30, count: 8 },
];

const domainColor: Record<string, string> = {
  Algebra: "text-accent", "Advanced Math": "text-accent2",
  "Geometry and Trigonometry": "text-ok", "Problem-Solving and Data Analysis": "text-warn",
};

export default function GeneratePage() {
  const [specs, setSpecs] = useState<SpecMeta[]>([]);
  const [sel, setSel] = useState("");
  const [count, setCount] = useState(10);
  const [mc, setMc] = useState(70);
  const [easy, setEasy] = useState(25);
  const [hard, setHard] = useState(25);
  const [showAnswers, setShowAnswers] = useState(true);
  const [items, setItems] = useState<Item[]>([]);
  const [starred, setStarred] = useState<Set<string>>(new Set());
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [cancel, setCancel] = useState(false);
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

  async function generateChunk(
    want: number,
    avoidTopics: string[],
    diversitySeed: number,
  ): Promise<{ items: Item[]; subsection: string; error?: string }> {
    const r = await fetch("/api/generate", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        subsection_id: sel, count: want, mc_pct: mc, difficulty_mix: { easy, medium, hard },
        avoid_topics: avoidTopics, diversity_seed: diversitySeed,
      }),
    });
    const text = await r.text();
    const line = text.trim().split("\n").map((l) => l.trim()).filter(Boolean).pop() || "";
    let d: any;
    try { d = JSON.parse(line); }
    catch { return { items: [], subsection: "", error: r.status === 504 ? "Timed out — try again." : `Server error (${r.status})` }; }
    if (d.ok === false || d.error) return { items: [], subsection: "", error: d.error || "failed" };
    return { items: d.items || [], subsection: d.subsection };
  }

  async function generate() {
    setLoading(true); setErr(""); setItems([]); setMeta(null); setProgress(""); setCancel(false); setStarred(new Set());
    const CHUNK = 3;
    let all: Item[] = [];
    let subsection = "";
    // Topics produced so far this run, fed forward to each subsequent chunk so passages
    // stay distinct across the whole batch (each chunk is its own stateless LLM call).
    const usedTopics: string[] = [];
    const runSeed = Math.floor(Math.random() * 1e9);
    try {
      let remaining = count;
      let chunkIdx = 0;
      while (remaining > 0) {
        if (cancel) break;
        const want = Math.min(CHUNK, remaining);
        setProgress(`Generating ${all.length + 1}–${all.length + want} of ${count}…`);
        // Vary the seed per chunk so different chunks foreground different topic domains.
        const res = await generateChunk(want, usedTopics, runSeed + chunkIdx * 101);
        if (res.error) { if (!all.length) setErr(res.error); break; }
        subsection = res.subsection || subsection;
        const base = all.length;
        res.items.forEach((it, i) => (it.item_id = `${(it.item_id.split("-")[0] || "ITEM")}-${String(base + i + 1).padStart(3, "0")}`));
        res.items.forEach((it) => { if (it.topic) usedTopics.push(it.topic); });
        all = [...all, ...res.items];
        setItems([...all]);
        remaining -= want;
        chunkIdx += 1;
      }
      if (all.length) setMeta({ passed: all.filter((it) => it.qa?.verify_pass !== false).length, total: all.length, subsection });
    } catch (e: any) { if (!all.length) setErr(e.message); }
    finally { setLoading(false); setProgress(""); }
  }

  function setBusy(id: string, on: boolean) {
    setBusyIds((prev) => { const n = new Set(prev); on ? n.add(id) : n.delete(id); return n; });
  }

  async function regenItem(it: Item, opts: { nudge?: "harder" | "easier" | "variant" } = {}) {
    setBusy(it.item_id, true);
    try {
      const r = await fetch("/api/generate/item", {
        method: "POST", headers: { "content-type": "application/json" },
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
    onEdit: (x, patch) => setItems((p) => p.map((y) => (y.item_id === x.item_id ? { ...y, ...patch } : y))),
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
          <label className="label">Subsection</label>
          <SubsectionPicker specs={specs} value={sel} onChange={setSel} />
          {selMeta && <p className={`text-xs mt-1 ${domainColor[selMeta.domain] ?? "text-gray-500"}`}>{selMeta.domain}</p>}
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
          <button className="btn-ghost w-full" onClick={() => setCancel(true)}>Stop</button>
        )}
        {loading && progress && <p className="text-gray-400 text-xs">{progress}</p>}
        {err && <p className="text-bad text-xs">{err}</p>}
      </aside>

      <section>
        {(meta || loading) && (
          <div className="flex flex-wrap items-center gap-3 mb-4 sticky top-0 z-10 bg-ink/80 backdrop-blur py-2">
            <h2 className="font-semibold">{meta?.subsection || selMeta?.subsection}</h2>
            {meta && <span className="pill bg-ok/15 text-ok">{meta.passed}/{meta.total} verified</span>}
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
