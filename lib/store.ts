// Persistence via Netlify Blobs (zero-config). Multi-tenant by org prefix. SaaS-ready.
import { store, updateJSON } from "./atomic-store";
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

function banks() { return store("banks"); }
function runs() { return store("runs"); }
function usage() { return store("usage"); }
function topics() { return store("topics"); }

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
  await updateJSON<{ topics: string[] }>("topics", key, () => ({ topics: [] }), (prev) => {
    const seen = new Set<string>();
    return { topics: [...clean, ...prev.topics].filter((topic) => {
      const key = topic.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key); return true;
    }).slice(0, TOPIC_MEMORY_CAP) };
  });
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
export async function getUsage(org: string): Promise<number> {
  const month = new Date().toISOString().slice(0, 7);
  const current = await usage().get(`${org}/${month}`, { type: "json" }) as { items: number; pending?: Record<string, { count: number }> } | null;
  return (current?.items ?? 0) + Object.values(current?.pending ?? {}).reduce((n, r) => n + r.count, 0);
}
