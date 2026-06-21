"use client";
import { useEffect, useState } from "react";
import { QuestionCard } from "@/components/QuestionCard";
import type { Item } from "@/lib/specpack";

interface SpecMeta { id: string; subsection: string; domain: string; status: string; }

export default function GeneratePage() {
  const [specs, setSpecs] = useState<SpecMeta[]>([]);
  const [sel, setSel] = useState("");
  const [count, setCount] = useState(10);
  const [mc, setMc] = useState(70);
  const [easy, setEasy] = useState(25);
  const [hard, setHard] = useState(25);
  const [showAnswers, setShowAnswers] = useState(true);
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(false);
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

  // The server caps each request to a small chunk; loop until we reach `count`.
  async function generateChunk(want: number): Promise<{ items: Item[]; subsection: string; error?: string }> {
    const r = await fetch("/api/generate", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ subsection_id: sel, count: want, mc_pct: mc, difficulty_mix: { easy, medium, hard } }),
    });
    // response is keepalive-streamed text ending in a JSON line
    const text = await r.text();
    const line = text.trim().split("\n").map((l) => l.trim()).filter(Boolean).pop() || "";
    let d: any;
    try { d = JSON.parse(line); }
    catch { return { items: [], subsection: "", error: r.status === 504 ? "Timed out — try again." : `Server error (${r.status})` }; }
    if (d.ok === false || d.error) return { items: [], subsection: "", error: d.error || "failed" };
    return { items: d.items || [], subsection: d.subsection };
  }

  async function generate() {
    setLoading(true); setErr(""); setItems([]); setMeta(null); setProgress("");
    const CHUNK = 5;
    let all: Item[] = [];
    let subsection = "";
    try {
      let remaining = count;
      while (remaining > 0) {
        const want = Math.min(CHUNK, remaining);
        setProgress(`Generating ${all.length + 1}–${all.length + want} of ${count}…`);
        const res = await generateChunk(want);
        if (res.error) { if (!all.length) { setErr(res.error); } break; }
        subsection = res.subsection || subsection;
        // renumber sequentially across chunks
        const base = all.length;
        res.items.forEach((it, i) => (it.item_id = `${(it.item_id.split("-")[0] || "ITEM")}-${String(base + i + 1).padStart(3, "0")}`));
        all = [...all, ...res.items];
        setItems([...all]);
        remaining -= want;
      }
      if (all.length) {
        const passed = all.filter((it) => it.qa?.verify_pass !== false).length;
        setMeta({ passed, total: all.length, subsection });
      }
    } catch (e: any) { if (!all.length) setErr(e.message); }
    finally { setLoading(false); setProgress(""); }
  }

  async function saveBank() {
    const name = prompt("Name this set:", `${meta?.subsection} — ${new Date().toLocaleDateString()}`);
    if (!name) return;
    const r = await fetch("/api/banks", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, subsection_id: sel, items, params: { count, mc, easy, medium, hard } }),
    });
    if (r.ok) alert("Saved to Library."); else alert("Save failed.");
  }

  function exportFile(fmt: "xlsx" | "csv" | "json") {
    if (fmt === "json") return download(`${sel}.json`, JSON.stringify(items, null, 2), "application/json");
    if (fmt === "csv") return download(`${sel}.csv`, toCSV(items), "text/csv");
    // xlsx via server (export module)
    fetch("/api/export", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ items, format: "xlsx", subsection: meta?.subsection }),
    }).then(async (r) => {
      if (!r.ok) { alert("xlsx export not available yet — use CSV."); return; }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = `${sel}.xlsx`; a.click();
      URL.revokeObjectURL(url);
    });
  }

  const byDomain = specs.reduce<Record<string, SpecMeta[]>>((acc, s) => {
    (acc[s.domain] ??= []).push(s); return acc;
  }, {});

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-6">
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
          <p className="text-xs text-gray-500 mt-1">{specs.length} styles available</p>
        </div>

        <div>
          <label className="label">How many ({count})</label>
          <input type="range" min={1} max={50} value={count} onChange={(e) => setCount(+e.target.value)} className="w-full" />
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

        <button className="btn-primary w-full" disabled={loading || !sel} onClick={generate}>
          {loading ? "Generating…" : "Generate"}
        </button>
        {loading && progress && <p className="text-gray-400 text-xs">{progress}</p>}
        {err && <p className="text-bad text-xs">{err}</p>}
      </aside>

      <section>
        {meta && (
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <h2 className="font-semibold">{meta.subsection}</h2>
            <span className="pill bg-ok/15 text-ok">{meta.passed}/{meta.total} verified</span>
            <label className="text-xs text-gray-400 flex items-center gap-1 ml-auto">
              <input type="checkbox" checked={showAnswers} onChange={(e) => setShowAnswers(e.target.checked)} /> answer key
            </label>
            <button className="btn-ghost" onClick={saveBank}>Save</button>
            <div className="flex gap-1">
              <button className="btn-ghost" onClick={() => exportFile("xlsx")}>xlsx</button>
              <button className="btn-ghost" onClick={() => exportFile("csv")}>csv</button>
              <button className="btn-ghost" onClick={() => window.print()}>print</button>
            </div>
          </div>
        )}

        {!items.length && !loading && (
          <div className="card p-10 text-center text-gray-500">
            Pick a subsection and style, then Generate.
          </div>
        )}
        {loading && <div className="card p-10 text-center text-gray-400">Generating & verifying…</div>}

        <div className="space-y-3">
          {items.map((it, i) => <QuestionCard key={it.item_id + i} item={it} index={i} showAnswer={showAnswers} />)}
        </div>
      </section>
    </div>
  );
}

function toCSV(items: Item[]): string {
  const head = ["item_id", "type_tag", "format", "tier", "stem", "A", "B", "C", "D", "key", "spr_accepted_forms"];
  const rows = items.map((i) => [
    i.item_id, i.type_tag, i.format, i.tier, i.stem,
    i.options?.A ?? "", i.options?.B ?? "", i.options?.C ?? "", i.options?.D ?? "",
    i.key, i.spr_accepted_forms ?? "",
  ].map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","));
  return [head.join(","), ...rows].join("\n");
}

function download(name: string, data: string, type: string) {
  const blob = new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}
