// Student quiz attempts — persistence for student mode + analytics. Netlify Blobs, org-scoped.
import { getStore } from "@netlify/blobs";

export interface PerItem {
  item_id: string;
  type_tag: string;
  subsection_id: string;
  tier: "Easy" | "Medium" | "Hard";
  correct: boolean;
}

export interface Attempt {
  id: string;
  org: string;
  bank_id: string;
  bank_name: string;
  student?: string;
  total: number;
  correct: number;
  per_item: PerItem[];
  created_at: string;
}

function store() { return getStore({ name: "attempts", consistency: "strong" }); }

export async function recordAttempt(a: Attempt): Promise<void> {
  await store().setJSON(`${a.org}/${a.id}`, a);
}

export async function listAttempts(org: string): Promise<Attempt[]> {
  const { blobs } = await store().list({ prefix: `${org}/` });
  const out: Attempt[] = [];
  for (const b of blobs) {
    const v = (await store().get(b.key, { type: "json" })) as Attempt | null;
    if (v) out.push(v);
  }
  return out.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

// Normalize an SPR answer for comparison (mirror grid rules loosely).
export function answerMatches(format: "MC" | "SPR", key: unknown, accepted: unknown, given: unknown): boolean {
  if (given == null) return false;
  const g0 = String(given);
  if (format === "MC") return g0.trim().toUpperCase() === String(key).trim().toUpperCase();
  const norm = (s: string) => s.replace(/\s+/g, "").replace(/^\+/, "");
  const acceptedList = Array.isArray(accepted)
    ? accepted.map((x) => String(x))
    : accepted != null
      ? String(accepted).split(/[;,]/)
      : [];
  const forms = [String(key), ...acceptedList].map((s) => norm(String(s)));
  const g = norm(g0);
  if (forms.includes(g)) return true;
  // numeric equality fallback
  const gv = toNum(g);
  return gv !== null && forms.some((f) => { const fv = toNum(f); return fv !== null && Math.abs(fv - gv) < 1e-9; });
}

function toNum(s: string): number | null {
  if (/^-?\d+(\.\d+)?$/.test(s)) return parseFloat(s);
  const f = s.match(/^(-?\d+)\/(\d+)$/);
  if (f) return parseInt(f[1]) / parseInt(f[2]);
  return null;
}
