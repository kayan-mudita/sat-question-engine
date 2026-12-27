import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { authSecret, codeTable, validSession, type Session } from "./session-config";
import { getOrg, getPlan } from "./billing";
export type { Session } from "./session-config";
const COOKIE = "sat_session";

export function resolveCode(code: string): Session | null {
  return codeTable().get(code.trim()) ?? null;
}

export async function mintSession(s: Session): Promise<string> {
  if (!validSession(s)) throw new Error("Invalid session");
  return new SignJWT({ ...s }).setProtectedHeader({ alg: "HS256" })
    .setIssuedAt().setExpirationTime("30d").sign(authSecret());
}

export async function refreshSession(s: Session): Promise<Session | null> {
  // Resolve current seeded entitlements too, so removing/changing a code takes effect.
  if (s.source !== "billing") {
    const seeded = [...codeTable().values()].find((v) => v.org === s.org && v.user === s.user);
    if (seeded) return seeded;
    if (s.source === "seeded") return null;
  }
  const org = await getOrg(s.org);
  const plan = org && getPlan(org.plan);
  if (!org?.active || org.email !== s.user || !plan) return null;
  return { org: org.org, user: org.email, role: "owner", limit: plan.monthlyItems, source: "billing" };
}

export async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, authSecret(), { algorithms: ["HS256"] });
    if (!validSession(payload)) return null;
    return await refreshSession(payload);
  } catch {
    return null; // Fail closed; never trust stale entitlements when storage is unavailable.
  }
}

export function canManagePool(session: Session): boolean {
  return session.role === "owner" && (process.env.BANK_ADMIN_USERS ?? "")
    .split(",").map((s) => s.trim()).filter(Boolean).includes(session.user);
}
