// Lightweight auth: access-code -> org session as a signed JWT cookie. SaaS-ready seam:
// swap ACCESS_CODES for a users table later without touching callers.
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

const COOKIE = "sat_session";

function secret(): Uint8Array {
  return new TextEncoder().encode(process.env.AUTH_SECRET || "dev-insecure-secret-change-me");
}

export interface Session { org: string; user: string; role: "owner" | "member"; limit: number; }

// ACCESS_CODES env format: "code:org:user:role:monthlyLimit,code2:..."
// default seed lets you in immediately; override in Netlify env for customers.
function codeTable(): Record<string, Session> {
  const raw = process.env.ACCESS_CODES || "kayan-admin:mudita:kayan:owner:100000";
  const table: Record<string, Session> = {};
  for (const row of raw.split(",")) {
    const [code, org, user, role, limit] = row.split(":");
    if (!code) continue;
    table[code.trim()] = { org, user, role: (role as any) || "member", limit: parseInt(limit || "2000", 10) };
  }
  return table;
}

export function resolveCode(code: string): Session | null {
  return codeTable()[code.trim()] ?? null;
}

export async function mintSession(s: Session): Promise<string> {
  return await new SignJWT({ ...s })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(secret());
}

export async function setSessionCookie(token: string) {
  cookies().set(COOKIE, token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
}

export async function clearSession() {
  cookies().delete(COOKIE);
}

export async function getSession(): Promise<Session | null> {
  const token = cookies().get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return { org: payload.org as string, user: payload.user as string, role: payload.role as any, limit: payload.limit as number };
  } catch {
    return null;
  }
}
