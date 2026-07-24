// Stripe billing + dynamic org provisioning. Env-driven: STRIPE_SECRET_KEY and
// STRIPE_WEBHOOK_SECRET enable self-serve signup; absent them, /signup shows a
// "billing not configured" notice and the seeded ACCESS_CODES flow keeps working.
// Orgs provisioned here live in the "orgs" Blobs store; login checks env codes first,
// then this store (lib/auth.ts stays the JWT layer).
import Stripe from "stripe";
import { getStore } from "@netlify/blobs";
import type { Session } from "./auth";

export interface Plan {
  id: "starter" | "pro" | "studio";
  name: string;
  priceUsd: number;        // monthly
  monthlyItems: number;    // generation limit
  blurb: string;
}

export const PLANS: Plan[] = [
  { id: "starter", name: "Starter", priceUsd: 49, monthlyItems: 500, blurb: "Solo tutor. 500 verified questions a month." },
  { id: "pro", name: "Pro", priceUsd: 149, monthlyItems: 2500, blurb: "Busy practice. 2,500 questions, quizzes, analytics." },
  { id: "studio", name: "Studio", priceUsd: 399, monthlyItems: 10000, blurb: "Tutoring company. 10,000 questions, full branding." },
];

export function getPlan(id: string): Plan | null {
  return PLANS.find((p) => p.id === id) ?? null;
}

export function billingConfigured(): boolean {
  return !!process.env.STRIPE_SECRET_KEY;
}

let _stripe: Stripe | null = null;
export function stripe(): Stripe {
  if (!_stripe) _stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "", { apiVersion: "2025-06-30.basil" as Stripe.LatestApiVersion });
  return _stripe;
}

// ---- dynamic orgs ----

export interface OrgRecord {
  org: string;              // slug, also the tenant key in every other store
  name: string;
  email: string;
  plan: Plan["id"];
  access_code: string;
  stripe_customer?: string;
  stripe_subscription?: string;
  active: boolean;
  created_at: string;
}

function orgs() { return getStore({ name: "orgs", consistency: "strong" }); }

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "org";

function randomCode(): string {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789"; // no lookalikes
  let out = "";
  for (let i = 0; i < 12; i++) out += abc[Math.floor(Math.random() * abc.length)];
  return `sat-${out}`;
}

// Idempotent by checkout-session id: webhook and success page can both call this.
export async function provisionOrg(opts: { checkoutId: string; name: string; email: string; plan: Plan["id"]; customer?: string; subscription?: string }): Promise<OrgRecord> {
  const byCheckout = (await orgs().get(`by-checkout/${opts.checkoutId}`, { type: "json" })) as OrgRecord | null;
  if (byCheckout) return byCheckout;

  let base = slug(opts.name);
  let org = base;
  for (let i = 2; (await orgs().get(`org/${org}`, { type: "json" })) != null; i++) org = `${base}-${i}`;

  const rec: OrgRecord = {
    org, name: opts.name, email: opts.email, plan: opts.plan,
    access_code: randomCode(),
    stripe_customer: opts.customer, stripe_subscription: opts.subscription,
    active: true, created_at: new Date().toISOString(),
  };
  await orgs().setJSON(`org/${org}`, rec);
  await orgs().setJSON(`code/${rec.access_code}`, { org });
  await orgs().setJSON(`by-checkout/${opts.checkoutId}`, rec);
  if (opts.customer) await orgs().setJSON(`by-customer/${opts.customer}`, { org });
  return rec;
}

export async function getOrg(org: string): Promise<OrgRecord | null> {
  return (await orgs().get(`org/${org}`, { type: "json" })) as OrgRecord | null;
}

export async function getOrgByCustomer(customer: string): Promise<OrgRecord | null> {
  const ptr = (await orgs().get(`by-customer/${customer}`, { type: "json" })) as { org: string } | null;
  return ptr ? getOrg(ptr.org) : null;
}

export async function setOrgActive(org: string, active: boolean): Promise<void> {
  const rec = await getOrg(org);
  if (!rec) return;
  await orgs().setJSON(`org/${org}`, { ...rec, active });
}

// Login-time resolution for dynamically provisioned codes (env ACCESS_CODES win first —
// see the login route). Owner session; limit comes from the live plan.
export async function resolveDynamicCode(code: string): Promise<Session | null> {
  const ptr = (await orgs().get(`code/${code.trim()}`, { type: "json" }).catch(() => null)) as { org: string } | null;
  if (!ptr) return null;
  const rec = await getOrg(ptr.org);
  if (!rec || !rec.active) return null;
  const plan = getPlan(rec.plan);
  return { org: rec.org, user: rec.email, role: "owner", limit: plan?.monthlyItems ?? 500 };
}
