export interface Session {
  org: string;
  user: string;
  role: "owner" | "member";
  limit: number;
  source?: "seeded" | "billing" | "sponsored";
}

export function authSecret(): Uint8Array {
  const value = process.env.AUTH_SECRET;
  if (!value || value.length < 32) throw new Error("AUTH_SECRET must contain at least 32 characters");
  return new TextEncoder().encode(value);
}

export function validSession(value: unknown): value is Session {
  if (!value || typeof value !== "object") return false;
  const s = value as Session;
  return typeof s.org === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(s.org)
    && typeof s.user === "string" && s.user.length > 0 && s.user.length <= 320
    && (s.role === "owner" || s.role === "member")
    && Number.isSafeInteger(s.limit) && s.limit > 0
    && (s.source == null || s.source === "seeded" || s.source === "billing" || (s.source==="sponsored"&&s.role==="member"));
}

export function codeTable(): Map<string, Session> {
  const table = new Map<string, Session>();
  for (const row of (process.env.ACCESS_CODES ?? "").split(",")) {
    if (!row.trim()) continue;
    const [rawCode, org, user, role = "member", rawLimit = "2000", extra] = row.trim().split(":");
    const session = { org, user, role, limit: Number(rawLimit), source: "seeded" };
    if (!rawCode?.trim() || extra != null || !validSession(session)) throw new Error("Invalid ACCESS_CODES entry");
    table.set(rawCode.trim(), session);
  }
  return table;
}
