// Org-level branding config and saved presets via Netlify Blobs.
// Multi-tenant by org prefix, matching the pattern in lib/store.ts.
import { getStore } from "@netlify/blobs";

// ─── Stores ──────────────────────────────────────────────────────────────────

function orgconfigStore() {
  return getStore({ name: "orgconfig", consistency: "strong" });
}

function presetsStore() {
  return getStore({ name: "presets", consistency: "strong" });
}

// ─── Branding ─────────────────────────────────────────────────────────────────

export interface OrgConfig {
  name?: string;
  logoUrl?: string;
  accent?: string;
  footer?: string;
}

/** Key: `${org}` */
export async function getOrgConfig(org: string): Promise<OrgConfig> {
  const v = (await orgconfigStore().get(org, { type: "json" })) as OrgConfig | null;
  return v ?? {};
}

export async function setOrgConfig(org: string, cfg: OrgConfig): Promise<void> {
  await orgconfigStore().setJSON(org, cfg);
}

// ─── Presets ──────────────────────────────────────────────────────────────────

export interface Preset {
  id: string;
  name: string;
  subsection_id?: string;
  count: number;
  mc: number;
  easy: number;
  hard: number;
}

/** Key pattern: `${org}/${id}` */
export async function listPresets(org: string): Promise<Preset[]> {
  const { blobs } = await presetsStore().list({ prefix: `${org}/` });
  const out: Preset[] = [];
  for (const b of blobs) {
    const v = (await presetsStore().get(b.key, { type: "json" })) as Preset | null;
    if (v) out.push(v);
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export async function savePreset(org: string, p: Preset): Promise<void> {
  await presetsStore().setJSON(`${org}/${p.id}`, p);
}

export async function deletePreset(org: string, id: string): Promise<void> {
  await presetsStore().delete(`${org}/${id}`);
}
