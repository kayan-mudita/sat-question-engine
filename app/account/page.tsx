"use client";

import { useEffect, useState } from "react";
import type { OrgConfig, Preset } from "@/lib/orgconfig";

interface UsageData {
  org: string;
  user: string;
  role: "owner" | "member";
  used: number;
  limit: number;
  month: string; // YYYY-MM
}

function formatMonth(ym: string): string {
  const [year, month] = ym.split("-");
  const d = new Date(parseInt(year, 10), parseInt(month, 10) - 1, 1);
  return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

// ─── Branding Section ─────────────────────────────────────────────────────────

function BrandingSection({ role }: { role: "owner" | "member" }) {
  const [form, setForm] = useState<OrgConfig>({ name: "", logoUrl: "", accent: "#6366f1", footer: "" });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/org")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: OrgConfig | null) => {
        if (data) {
          setForm({
            name: data.name ?? "",
            logoUrl: data.logoUrl ?? "",
            accent: data.accent ?? "#6366f1",
            footer: data.footer ?? "",
          });
        }
      })
      .catch(() => setLoadError("Failed to load branding"));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    try {
      const res = await fetch("/api/org", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!res.ok) throw new Error(await res.text());
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch {
      // keep saving=false, show nothing — could add toast later
    } finally {
      setSaving(false);
    }
  }

  const isOwner = role === "owner";

  return (
    <div className="card p-5 space-y-4">
      <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Branding</h2>

      {loadError && <p className="text-xs text-red-400">{loadError}</p>}

      {!isOwner && (
        <p className="text-xs text-gray-500">Only owners can edit branding.</p>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="label">Org display name</label>
          <input
            className="input w-full"
            type="text"
            placeholder="Acme Prep"
            value={form.name ?? ""}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            disabled={!isOwner}
          />
        </div>

        <div>
          <label className="label">Logo URL</label>
          <input
            className="input w-full"
            type="url"
            placeholder="https://example.com/logo.png"
            value={form.logoUrl ?? ""}
            onChange={(e) => setForm((f) => ({ ...f, logoUrl: e.target.value }))}
            disabled={!isOwner}
          />
        </div>

        <div className="flex items-center gap-4">
          <div className="flex-1">
            <label className="label">Accent color</label>
            <input
              className="input w-full"
              type="text"
              placeholder="#6366f1"
              value={form.accent ?? ""}
              onChange={(e) => setForm((f) => ({ ...f, accent: e.target.value }))}
              disabled={!isOwner}
            />
          </div>
          {/* Live preview chip */}
          <div className="mt-4 flex-shrink-0">
            <span
              className="inline-block px-3 py-1 rounded-full text-xs font-semibold text-white transition-colors"
              style={{ backgroundColor: form.accent || "#6366f1" }}
            >
              preview
            </span>
          </div>
        </div>

        <div>
          <label className="label">Footer text</label>
          <input
            className="input w-full"
            type="text"
            placeholder="© 2025 Acme Prep. All rights reserved."
            value={form.footer ?? ""}
            onChange={(e) => setForm((f) => ({ ...f, footer: e.target.value }))}
            disabled={!isOwner}
          />
        </div>

        {isOwner && (
          <button
            type="submit"
            className="btn-primary w-full"
            disabled={saving}
          >
            {saving ? "Saving…" : saved ? "Saved ✓" : "Save branding"}
          </button>
        )}
      </form>
    </div>
  );
}

// ─── Presets Section ──────────────────────────────────────────────────────────

function PresetsSection() {
  const [presets, setPresets] = useState<Preset[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function load() {
    try {
      const res = await fetch("/api/presets");
      if (res.ok) {
        const data = (await res.json()) as { presets: Preset[] };
        setPresets(data.presets);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/presets?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (res.ok) setPresets((ps) => ps.filter((p) => p.id !== id));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="card p-5 space-y-4">
      <div className="flex items-baseline justify-between">
        <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Saved presets</h2>
        <span className="text-xs text-gray-500">{presets.length} saved</span>
      </div>

      {loading && <p className="text-xs text-gray-500">Loading…</p>}

      {!loading && presets.length === 0 && (
        <p className="text-xs text-gray-500">
          No presets saved yet. Save a preset from the Generate page to reuse your favourite settings.
        </p>
      )}

      {presets.length > 0 && (
        <ul className="space-y-2">
          {presets.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 rounded-lg bg-white/5 px-3 py-2">
              <div className="min-w-0">
                <p className="text-sm font-medium text-white truncate">{p.name}</p>
                <p className="text-xs text-gray-500 mt-0.5">
                  {p.count} questions · {p.mc} MC · {p.easy} easy · {p.hard} hard
                  {p.subsection_id ? ` · ${p.subsection_id}` : ""}
                </p>
              </div>
              <button
                className="btn-ghost shrink-0 px-2 py-1 text-xs text-red-400 hover:text-red-300"
                onClick={() => handleDelete(p.id)}
                disabled={deletingId === p.id}
                aria-label={`Delete preset ${p.name}`}
              >
                {deletingId === p.id ? "…" : "Delete"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AccountPage() {
  const [data, setData] = useState<UsageData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/usage")
      .then((r) => {
        if (!r.ok) throw new Error("Not authenticated");
        return r.json() as Promise<UsageData>;
      })
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <p className="text-red-400 text-sm">{error}</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <p className="text-gray-500 text-sm">Loading…</p>
      </div>
    );
  }

  const pct = data.limit > 0 ? Math.min(100, Math.round((data.used / data.limit) * 100)) : 0;
  const remaining = Math.max(0, data.limit - data.used);
  const barColor = pct >= 90 ? "bg-red-500" : pct >= 70 ? "bg-yellow-500" : "bg-accent";

  return (
    <div className="max-w-lg mx-auto mt-10 space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Account</h1>
        <p className="text-sm text-gray-400 mt-0.5">Manage your session and monitor usage.</p>
      </div>

      {/* Identity card */}
      <div className="card p-5 space-y-4">
        <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Organization</h2>
        <div className="space-y-3">
          <div>
            <span className="label">Org</span>
            <p className="text-sm font-medium text-white">{data.org}</p>
          </div>
          <div>
            <span className="label">Signed in as</span>
            <p className="text-sm text-gray-200">{data.user}</p>
          </div>
          <div>
            <span className="label">Role</span>
            <span
              className={`pill ${
                data.role === "owner"
                  ? "bg-accent/20 text-accent"
                  : "bg-white/10 text-gray-300"
              }`}
            >
              {data.role}
            </span>
          </div>
        </div>
      </div>

      {/* Usage card */}
      <div className="card p-5 space-y-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Usage</h2>
          <span className="text-xs text-gray-500">{formatMonth(data.month)}</span>
        </div>

        {/* Meter numbers */}
        <div className="flex items-end justify-between">
          <div>
            <p className="text-2xl font-semibold tabular-nums">
              {data.used.toLocaleString()}
              <span className="text-base font-normal text-gray-500"> / {data.limit.toLocaleString()}</span>
            </p>
            <p className="text-xs text-gray-500 mt-0.5">questions generated this month</p>
          </div>
          <p className="text-sm font-medium text-gray-300">{pct}%</p>
        </div>

        {/* Progress bar */}
        <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${barColor}`}
            style={{ width: `${pct}%` }}
          />
        </div>

        <p className="text-xs text-gray-500">
          {remaining.toLocaleString()} question{remaining !== 1 ? "s" : ""} remaining this month.
        </p>

        {/* Explainer */}
        <p className="text-xs text-gray-500 border-t border-line pt-3">
          Limits reset on the first of each month and are shared across your organization.
          To adjust your limit, contact your administrator with your access code.
        </p>
      </div>

      {/* Branding */}
      <BrandingSection role={data.role} />

      {/* Saved presets */}
      <PresetsSection />

      {/* Sign out */}
      <form action="/api/auth/logout" method="post">
        <button type="submit" className="btn-ghost w-full">
          Sign out
        </button>
      </form>
    </div>
  );
}
