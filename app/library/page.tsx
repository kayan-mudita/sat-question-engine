"use client";
import { useEffect, useState } from "react";
import type { Bank } from "@/lib/store";

export default function Library() {
  const [banks, setBanks] = useState<Bank[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    const r = await fetch("/api/banks");
    const d = await r.json();
    setBanks(d.banks || []);
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  async function del(id: string) {
    if (!confirm("Delete this set?")) return;
    await fetch(`/api/banks?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    load();
  }

  return (
    <div>
      <h1 className="text-lg font-semibold mb-4">Library</h1>
      {loading && <div className="card p-8 text-center text-gray-400">Loading…</div>}
      {!loading && !banks.length && <div className="card p-10 text-center text-gray-500">No saved sets yet.</div>}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {banks.map((b) => (
          <div key={b.id} className="card p-4">
            <div className="font-medium">{b.name}</div>
            <div className="text-xs text-gray-500 mt-1">{b.items.length} items · {new Date(b.created_at).toLocaleString()}</div>
            <div className="text-xs text-gray-500">{b.subsection_id}</div>
            <div className="mt-3 flex gap-2">
              <button className="btn-ghost text-xs" onClick={() => del(b.id)}>Delete</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
