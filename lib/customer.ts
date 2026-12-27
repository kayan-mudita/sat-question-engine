import type { Buyer } from "./plans";
import { createHash, createHmac, randomInt, randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { authSecret, type Session } from "./session-config";
import { store, updateJSON } from "./atomic-store";
import { getOrg, getPlan, type Plan } from "./billing";
import type { NextRequest, NextResponse } from "next/server";
import { mintSession } from "./auth";

export const identityCookie = "sat_identity";
export const cookieConfig = { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/", maxAge: 30 * 86400 };
export const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export function emailAddress(value: unknown) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return email.length <= 254 && /^[a-z0-9_+.'-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email) ? email : null;
}
// Next normalizes 127.0.0.1 to localhost internally. Keep the browser's loopback
// origin for local cookies and redirects. Production always uses the Next origin.
export function appOrigin(req: NextRequest) {
  const host = req.headers.get("host");
  if (req.nextUrl.hostname==="localhost" && host==="127.0.0.1:"+req.nextUrl.port)
    return req.nextUrl.protocol+"//"+host;
  return req.nextUrl.origin;
}
export function sameSite(req: NextRequest) {
  return req.headers.get("origin") === appOrigin(req) && req.headers.get("sec-fetch-site") !== "cross-site";
}
export async function signIdentity(email: string) {
  return new SignJWT({ email }).setProtectedHeader({ alg: "HS256" }).setAudience("setwise-account")
    .setIssuedAt().setExpirationTime("30d").sign(authSecret());
}
export async function identity() {
  const token = (await cookies()).get(identityCookie)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, authSecret(), { algorithms: ["HS256"], audience: "setwise-account" });
    return emailAddress(payload.email);
  } catch { return null; }
}

export class LimitError extends Error {}
interface Challenge { hash: string; sent: number; attempts: number; nonce: string }
const codeHash = (email: string, code: string, nonce: string) =>
  createHmac("sha256", authSecret()).update(JSON.stringify([email, code, nonce])).digest("hex");

export async function sendCode(email: string, ip?: string | null) {
  if (!process.env.RESEND_API_KEY || !process.env.AUTH_FROM_EMAIL) throw new Error("Email unavailable");
  const now = Date.now();
  const nonce = randomUUID();
  const code = String(randomInt(100000, 1000000));
  const hash = codeHash(email, code, nonce);
  // Only use the address set by the hosting platform. Never trust forwarded client headers.
  for (const [scope, max] of [[email, 8], ...(ip ? [[ip, 30] as const] : [])] as const) {
    const hour = Math.floor(now / 3600000);
    await updateJSON("signin", "rate/" + digest(scope), () => ({ hour, count: 0 }), prev => {
      const count = prev.hour === hour ? prev.count + 1 : 1;
      if (count > max) throw new LimitError();
      return { hour, count };
    });
  }
  await updateJSON<Challenge>("signin", digest(email), () => ({ hash: "", sent: 0, attempts: 0, nonce: "" }), prev => {
    if (prev.sent > now - 60000) throw new LimitError();
    return { hash, sent: now, attempts: 0, nonce };
  });
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST", signal: AbortSignal.timeout(10000),
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + process.env.RESEND_API_KEY },
    body: JSON.stringify({ from: process.env.AUTH_FROM_EMAIL, to: [email], subject: "Your Setwise sign-in code",
      text: `Enter ${code} to sign in to Setwise. This code expires in 10 minutes. Never share it. If you did not request this code, you can ignore this email.` }),
  });
  if (!response.ok) throw new Error("Email delivery failed");
}
export async function verifyCode(email: string, code: string) {
  if (!/^\d{6}$/.test(code)) return false;
  const receipt = randomUUID();
  try {
    const result = await updateJSON<Challenge>("signin", digest(email), () => { throw new LimitError(); }, prev => {
      if (!prev.hash || prev.attempts >= 5 || prev.sent <= Date.now() - 600000) throw new LimitError();
      return prev.hash === codeHash(email, code, prev.nonce)
        ? { ...prev, hash: "", nonce: receipt } : { ...prev, attempts: prev.attempts + 1 };
    });
    return result.nonce === receipt;
  } catch (e) { if (e instanceof LimitError) return false; throw e; }
}

export interface Order { buyer?:Buyer; id: string; plan: Plan["id"]; checkout?: string; started: number }
export interface Customer { buyer?:Buyer; org?: string; order?: Order; completed?: string }
export function customer(email: string): Promise<Customer | null> {
  return store("customers").get(digest(email), { type: "json" });
}
export function changeCustomer(email: string, change: (value: Customer) => Customer) {
  return updateJSON<Customer>("customers", digest(email), () => ({}), change);
}
export async function membership(email: string) {
  const account = await customer(email);
  const record = account?.org && await getOrg(account.org);
  if (account?.org && (!record || record.email !== email)) throw new Error("Invalid membership");
  return record || null;
}
export async function enter(res: NextResponse, email: string) {
  const org = await membership(email);
  const plan = org && getPlan(org.plan);
  if (!org?.active || !plan) return false;
  res.cookies.set("sat_session", await mintSession({ org: org.org, user: email, role: "owner", limit: plan.monthlyItems, source: "billing" }), cookieConfig);
  return true;
}
export type Profile = { name: string; skill: string; delivery: "quiz" | "print"; goal?:"drill"|"full"|"check"; target?:number; testDate?:string; minutes?:number; prep?:"new"|"started"; refresher?:boolean; training?:import("./training").Training };
export const profileKey = (s: Session) => s.org + "/" + digest(s.user);
export const profile = (s: Session): Promise<Profile | null> => store("profiles").get(profileKey(s), { type: "json" });
