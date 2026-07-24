// Vetted item bank — pre-generated, verification-passed items served instantly.
// Pool is global (not org-scoped) but single-use: an item is consumed on serve, so no two
// orgs ever receive the same question. Only "plain" requests are bank-eligible (no hard
// constraints, no source passages) — constrained requests always generate live.
import { getStore } from "@netlify/blobs";
import type { Item, Tier } from "./specpack";

export interface BankedItem {
  item: Item;
  banked_at: string;
  tier: Tier;
}

function pool() { return getStore({ name: "itembank", consistency: "strong" }); }

const INDEX_KEY = (sub: string) => `${sub}/__index`;

interface PoolIndex { ids: string[] }

async function readIndex(sub: string): Promise<PoolIndex> {
  return ((await pool().get(INDEX_KEY(sub), { type: "json" })) as PoolIndex | null) ?? { ids: [] };
}

async function writeIndex(sub: string, idx: PoolIndex): Promise<void> {
  await pool().setJSON(INDEX_KEY(sub), idx);
}

export async function bankLevel(sub: string): Promise<number> {
  return (await readIndex(sub).catch(() => ({ ids: [] }))).ids.length;
}

export async function bankLevels(subs: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  await Promise.all(subs.map(async (s) => { out[s] = await bankLevel(s); }));
  return out;
}

// Deposit verified items into the pool. Caller is responsible for only depositing items
// with qa.verify_pass !== false.
export async function deposit(sub: string, items: Item[]): Promise<number> {
  if (!items.length) return 0;
  const idx = await readIndex(sub);
  for (const it of items) {
    const id = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const banked: BankedItem = { item: it, banked_at: new Date().toISOString(), tier: it.tier };
    await pool().setJSON(`${sub}/${id}`, banked);
    idx.ids.push(id);
  }
  await writeIndex(sub, idx);
  return items.length;
}

// Withdraw up to n items matching the requested difficulty mix (best-effort by tier;
// falls back to any tier). Consumed items are deleted so they are never served twice.
export async function withdraw(sub: string, n: number, difficulty_mix?: Record<string, number>): Promise<Item[]> {
  const idx = await readIndex(sub).catch(() => null);
  if (!idx || !idx.ids.length) return [];

  // Load candidates (bounded read: at most 4n lookups to find tier matches).
  const candidates: { id: string; b: BankedItem }[] = [];
  for (const id of idx.ids.slice(0, Math.max(n * 4, 12))) {
    const b = (await pool().get(`${sub}/${id}`, { type: "json" })) as BankedItem | null;
    if (b) candidates.push({ id, b });
    if (candidates.length >= n * 4) break;
  }

  // Order candidates to approximate the requested mix: build the target tier sequence,
  // pick a matching candidate per slot, fall back to anything left.
  const want: Tier[] = [];
  if (difficulty_mix) {
    const entries = Object.entries(difficulty_mix).filter(([, w]) => w > 0);
    const total = entries.reduce((s, [, w]) => s + w, 0) || 1;
    for (const [tier, w] of entries) {
      const k = Math.round((w / total) * n);
      // difficulty_mix keys are lowercase ("easy"); Item.tier is capitalized ("Easy").
      const t = (tier.charAt(0).toUpperCase() + tier.slice(1)) as Tier;
      for (let i = 0; i < k; i++) want.push(t);
    }
  }
  while (want.length < n) want.push(undefined as unknown as Tier); // any-tier slots

  const taken: { id: string; b: BankedItem }[] = [];
  const remaining = [...candidates];
  for (const tier of want.slice(0, n)) {
    let at = tier ? remaining.findIndex((c) => c.b.tier === tier) : 0;
    if (at === -1) at = 0;
    if (!remaining.length) break;
    taken.push(remaining.splice(at, 1)[0]);
  }

  // Consume: delete blobs + update index.
  const takenIds = new Set(taken.map((t) => t.id));
  await Promise.all(taken.map((t) => pool().delete(`${sub}/${t.id}`)));
  await writeIndex(sub, { ids: idx.ids.filter((id) => !takenIds.has(id)) });

  return taken.map((t) => ({
    ...t.b.item,
    qa: { ...(t.b.item.qa ?? {}), from_bank: true },
  }));
}
