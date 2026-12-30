import { randomUUID } from "node:crypto";
import { store, updateJSON } from "./atomic-store";
import { matchesStructural, type GenConstraints } from "./constraints";
import { validateItem } from "./item-validation";
import { VERIFIER_VERSION } from "./verify";
import type { Item } from "./specpack";
export interface BankedItem { item: Item; banked_at: string; }
interface PoolIndex { ids: string[]; }
const key = (sub: string) => `${sub}/__index`;
const safeSub = (sub: string) => { if (!/^[a-z0-9-]{1,100}$/.test(sub)) throw new Error("Invalid subsection"); };
function vetted(item: Item): boolean {
  return !validateItem(item).length && item.qa?.verification === "confirmed" && item.qa.verifier_version === VERIFIER_VERSION;
}
export async function bankLevel(sub: string): Promise<number> {
  safeSub(sub);
  const index = await store("itembank").get(key(sub), { type: "json" }) as PoolIndex | null;
  return index?.ids.length ?? 0;
}
export async function bankLevels(subs: string[]): Promise<Record<string, number>> {
  return Object.fromEntries(await Promise.all(subs.map(async (sub) => [sub, await bankLevel(sub)])));
}
export async function deposit(sub: string, items: Item[]): Promise<number> {
  safeSub(sub);
  const accepted = items.filter(vetted);
  const ids: string[] = [];
  for (const item of accepted) {
    const id = randomUUID();
    await store("itembank").setJSON(`${sub}/${id}`, { item, banked_at: new Date().toISOString() });
    ids.push(id);
  }
  if (ids.length) await updateJSON<PoolIndex>("itembank", key(sub), () => ({ ids: [] }), (index) => ({ ids: [...index.ids, ...ids] }));
  return ids.length;
}
// `accept` leaves unwanted items in the shared pool for other organizations.
export async function withdraw(sub: string, n: number, constraints?: GenConstraints, accept: (item: Item) => boolean = () => true): Promise<Item[]> {
  safeSub(sub);
  const db = store("itembank");
  for (let attempt = 0; attempt < 12; attempt++) {
    const snapshot = await db.getWithMetadata(key(sub), { type: "json" });
    if (!snapshot?.data.ids.length) return [];
    if (!snapshot.etag) throw new Error("Pool index missing ETag");
    const index = snapshot.data as PoolIndex;
    const picked: { id: string; item: Item }[] = [];
    const stale = new Set<string>();
    for (const id of index.ids.slice(0, 200)) {
      const record = await db.get(`${sub}/${id}`, { type: "json" }) as BankedItem | null;
      if (!record || !vetted(record.item)) { stale.add(id); continue; }
      if (picked.length < n && matchesStructural(record.item, constraints) && accept(record.item)) picked.push({ id, item: record.item });
    }
    const removed = new Set([...stale, ...picked.map((p) => p.id)]);
    if (!removed.size) return [];
    // Claim by changing the index BEFORE deleting or returning items. Exactly one
    // concurrent caller can succeed with this snapshot; losers select again.
    const result = await db.setJSON(key(sub), { ids: index.ids.filter((id) => !removed.has(id)) }, { onlyIfMatch: snapshot.etag });
    if (!result.modified) continue;
    for (const id of removed) {
      try { await db.delete(`${sub}/${id}`); }
      catch { console.error("Consumed pool blob cleanup failed", { subsection: sub, id }); }
    }
    return picked.map(({ item }) => ({ ...item, qa: { ...item.qa, from_bank: true } }));
  }
  throw new Error("Pool is busy; please retry");
}
