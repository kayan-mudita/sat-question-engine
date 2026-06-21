"use client";

import { useEffect, useState } from "react";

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

      {/* Sign out */}
      <form action="/api/auth/logout" method="post">
        <button type="submit" className="btn-ghost w-full">
          Sign out
        </button>
      </form>
    </div>
  );
}
