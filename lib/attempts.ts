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

// Accept equivalent fractions and the grid-length decimal forms of recurring answers.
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
  if (!g) return false;
  const gv = toNum(g);
  if(gv===null||!Number.isFinite(gv))return false;
  return forms.some(f=>{
    const fv=toNum(f);
    if(fv===null||!Number.isFinite(fv))return false;
    if(Math.abs(fv-gv)<1e-9)return true;
    // A decimal too long for the grid may be rounded or truncated at
    // the fourth digit. Do not grant a general tolerance to fractions.
    if(g.includes("/")||!f.includes("/")||Math.sign(fv)!==Math.sign(gv))return false;
    const value=Math.abs(fv);
    const places=4-(value<1?0:Math.floor(Math.log10(value))+1);
    if(places<=0)return false;
    // A typed leading zero uses one of the five spaces: 5/6 is .8333 or 0.833.
    const lengths=/^-?0\./.test(g)?[places,places-1]:[places];
    return lengths.some(n=>{const scale=10**n;return [Math.trunc(value*scale),Math.round(value*scale)].some(v=>v/scale===Math.abs(gv));});
  });
}

function toNum(s: string): number | null {
  if (/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)) return parseFloat(s);
  const f = s.match(/^(-?\d+)\/(\d+)$/);
  if (f && Number(f[2])!==0) return Number(f[1]) / Number(f[2]);
  return null;
}
