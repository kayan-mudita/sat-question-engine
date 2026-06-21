"use client";
import { useEffect, useMemo, useState } from "react";
import { QuestionCard, type CardActions } from "@/components/QuestionCard";
import type { Item } from "@/lib/specpack";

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

  useEffect(() => {
    fetch("/api/specs").then((r) => r.json()).then((d) => {
      setSpecs(d.specs || []);
      if (d.specs?.[0]) setSel(d.specs[0].id);
    });
  }, []);

  const medium = Math.max(0, 100 - easy - hard);
  const selMeta = specs.find((s) => s.id === sel);

  async function generateChunk(want: number): Promise<{ items: Item[]; subsection: string; error?: string }> {
    const r = await fetch("/api/generate", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ subsection_id: sel, count: want, mc_pct: mc, difficulty_mix: { easy, medium, hard } }),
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
    try {
      let remaining = count;
      while (remaining > 0) {
        if (cancel) break;
        const want = Math.min(CHUNK, remaining);
        setProgress(`Generating ${all.length + 1}–${all.length + want} of ${count}…`);
        const res = await generateChunk(want);
        if (res.error) { if (!all.length) setErr(res.error); break; }
        subsection = res.subsection || subsection;
        const base = all.length;
        res.items.forEach((it, i) => (it.item_id = `${(it.item_id.split("-")[0] || "ITEM")}-${String(base + i + 1).padStart(3, "0")}`));
        all = [...all, ...res.items];
        setItems([...all]);
        remaining -= want;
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
    alert(r.ok ? "Saved to Library." : "Save failed.");
  }

  function exportFile(fmt: "xlsx" | "csv") {
    const toExport = starred.size ? items.filter((i) => starred.has(i.item_id)) : items;
    fetch("/api/export", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ items: toExport, format: fmt, subsection: meta?.subsection }),
    }).then(async (r) => {
      if (!r.ok) { alert(`${fmt} export failed`); return; }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = `${sel}.${fmt}`; a.click();
      URL.revokeObjectURL(url);
    });
  }

  const byDomain = specs.reduce<Record<string, SpecMeta[]>>((acc, s) => { (acc[s.domain] ??= []).push(s); return acc; }, {});

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-6">
      <aside className="card p-4 h-fit lg:sticky lg:top-4 space-y-4">
        <div>
          <label className="label">Subsection</label>
          <select className="input" value={sel} onChange={(e) => setSel(e.target.value)}>
            {Object.entries(byDomain).map(([dom, list]) => (
              <optgroup key={dom} label={dom}>
                {list.map((s) => <option key={s.id} value={s.id}>{s.subsection}</option>)}
              </optgroup>
            ))}
          </select>
          {selMeta && <p className={`text-xs mt-1 ${domainColor[selMeta.domain] ?? "text-gray-500"}`}>{selMeta.domain}</p>}
        </div>

        <div>
          <label className="label">Presets</label>
          <div className="flex flex-wrap gap-1">
            {PRESETS.map((p) => (
              <button key={p.name} className="btn-ghost text-xs" onClick={() => { setMc(p.mc); setEasy(p.easy); setHard(p.hard); setCount(p.count); }}>{p.name}</button>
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
            <button className="btn-ghost" disabled={!items.length} onClick={() => exportFile("xlsx")}>xlsx</button>
            <button className="btn-ghost" disabled={!items.length} onClick={() => exportFile("csv")}>csv</button>
            <button className="btn-ghost" disabled={!items.length} onClick={() => window.print()}>print</button>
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
          {loading && <div className="card p-6 text-center text-gray-500 animate-pulse">Generating & verifying…</div>}
        </div>
      </section>
    </div>
  );
}
