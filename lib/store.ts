// Persistence via Netlify Blobs (zero-config). Multi-tenant by org prefix. SaaS-ready.
import { getStore } from "@netlify/blobs";
import type { Item } from "./specpack";

export interface Bank {
  id: string;
  org: string;
  name: string;
  subsection_id: string;
  params: Record<string, unknown>;
  items: Item[];
  created_at: string;
  created_by: string;
}

export interface RunRecord {
  id: string;
  org: string;
  subsection_id: string;
  count: number;
  passed: number;
  created_at: string;
  created_by: string;
}

function banks() { return getStore({ name: "banks", consistency: "strong" }); }
function runs() { return getStore({ name: "runs", consistency: "strong" }); }
function usage() { return getStore({ name: "usage", consistency: "strong" }); }
function topics() { return getStore({ name: "topics", consistency: "strong" }); }

// Rolling memory of recently-generated passage subjects, per org + subsection. Fed back
// into the prompt as an avoid-list so newly generated R&W passages don't echo old ones.
const TOPIC_MEMORY_CAP = 200;

export async function getRecentTopics(org: string, subsection_id: string): Promise<string[]> {
  const key = `${org}/${subsection_id}`;
  return ((await topics().get(key, { type: "json" })) as { topics: string[] } | null)?.topics ?? [];
}

export async function addRecentTopics(org: string, subsection_id: string, fresh: string[]): Promise<void> {
  const clean = fresh.map((t) => t.trim()).filter(Boolean);
  if (!clean.length) return;
  const key = `${org}/${subsection_id}`;
  const prev = await getRecentTopics(org, subsection_id).catch(() => []);
  // Newest first, de-duped case-insensitively, capped FIFO.
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const t of [...clean, ...prev]) {
    const k = t.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    merged.push(t);
    if (merged.length >= TOPIC_MEMORY_CAP) break;
  }
  await topics().setJSON(key, { topics: merged });
}

export async function saveBank(b: Bank): Promise<void> {
  await banks().setJSON(`${b.org}/${b.id}`, b);
}

export async function getBank(org: string, id: string): Promise<Bank | null> {
  return (await banks().get(`${org}/${id}`, { type: "json" })) as Bank | null;
}

export async function listBanks(org: string): Promise<Bank[]> {
  const { blobs } = await banks().list({ prefix: `${org}/` });
  const out: Bank[] = [];
  for (const b of blobs) {
    const v = (await banks().get(b.key, { type: "json" })) as Bank | null;
    if (v) out.push(v);
  }
  return out.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function deleteBank(org: string, id: string): Promise<void> {
  await banks().delete(`${org}/${id}`);
}

export async function recordRun(r: RunRecord): Promise<void> {
  await runs().setJSON(`${r.org}/${r.id}`, r);
}

export async function listRuns(org: string): Promise<RunRecord[]> {
  const { blobs } = await runs().list({ prefix: `${org}/` });
  const out: RunRecord[] = [];
  for (const b of blobs) {
    const v = (await runs().get(b.key, { type: "json" })) as RunRecord | null;
    if (v) out.push(v);
  }
  return out.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

// usage metering: monthly item count per org
export async function addUsage(org: string, items: number): Promise<number> {
  const month = new Date().toISOString().slice(0, 7);
  const key = `${org}/${month}`;
  const cur = ((await usage().get(key, { type: "json" })) as { items: number } | null)?.items ?? 0;
  const next = cur + items;
  await usage().setJSON(key, { items: next });
  return next;
}

export async function getUsage(org: string): Promise<number> {
  const month = new Date().toISOString().slice(0, 7);
  return ((await usage().get(`${org}/${month}`, { type: "json" })) as { items: number } | null)?.items ?? 0;
}
