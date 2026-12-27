import Stripe from "stripe";
import { randomBytes, createHash } from "node:crypto";
import { createJSON, store, updateJSON } from "./atomic-store";
import type { Session } from "./session-config";

export interface Plan {
  id: "starter" | "pro" | "studio";
  name: string;
  priceUsd: number;
  monthlyItems: number;
  blurb: string;
}
export const PLANS: Plan[] = [
  { id: "starter", name: "Starter", priceUsd: 49, monthlyItems: 500, blurb: "Solo tutor. 500 questions a month." },
  { id: "pro", name: "Pro", priceUsd: 149, monthlyItems: 2500, blurb: "Busy practice. 2,500 questions, quizzes, analytics." },
  { id: "studio", name: "Studio", priceUsd: 399, monthlyItems: 10000, blurb: "Tutoring company. 10,000 questions, full branding." },
];
export function getPlan(id: string): Plan | null { return PLANS.find((p) => p.id === id) ?? null; }
export function billingConfigured(): boolean { return !!process.env.STRIPE_SECRET_KEY && !!process.env.STRIPE_WEBHOOK_SECRET; }
let client: Stripe | undefined;
export function stripe(): Stripe {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error("Billing is not configured");
  return client ??= new Stripe(process.env.STRIPE_SECRET_KEY);
}

export interface OrgRecord {
  org: string; name: string; email: string; plan: Plan["id"]; access_code: string;
  stripe_customer?: string; stripe_subscription?: string;
  active: boolean; created_at: string;
}
type ProvisionOptions = { checkoutId: string; name: string; email: string; plan: Plan["id"]; customer?: string; subscription?: string };

export async function provisionOrg(opts: ProvisionOptions): Promise<OrgRecord> {
  if (!getPlan(opts.plan) || !opts.checkoutId || !opts.email) throw new Error("Invalid checkout details");
  // Same checkout always claims the same org key. A create-only checkpoint selects one
  // access code; retries repair missing indexes without replacing current entitlements.
  const slug = opts.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "org";
  const candidate: OrgRecord = {
    org: `${slug}-${createHash("sha256").update(opts.checkoutId).digest("hex").slice(0, 24)}`,
    name: opts.name, email: opts.email, plan: opts.plan,
    access_code: `sat-${randomBytes(24).toString("base64url")}`,
    stripe_customer: opts.customer, stripe_subscription: opts.subscription,
    active: true, created_at: new Date().toISOString(),
  };
  const checkpoint = await createJSON("orgs", `by-checkout/${opts.checkoutId}`, candidate);
  const record = await createJSON("orgs", `org/${checkpoint.org}`, checkpoint);
  await store("orgs").setJSON(`code/${record.access_code}`, { org: record.org });
  if (record.stripe_customer) await store("orgs").setJSON(`by-customer/${record.stripe_customer}`, { org: record.org });
  return record;
}
export async function getOrg(org: string): Promise<OrgRecord | null> {
  return store("orgs").get(`org/${org}`, { type: "json" });
}
export async function getOrgByCheckout(id: string): Promise<OrgRecord | null> {
  const checkpoint = await store("orgs").get(`by-checkout/${id}`, { type: "json" }) as OrgRecord | null;
  return checkpoint ? getOrg(checkpoint.org) : null;
}
export async function getOrgByCustomer(customer: string): Promise<OrgRecord | null> {
  const pointer = await store("orgs").get(`by-customer/${customer}`, { type: "json" }) as { org: string } | null;
  return pointer ? getOrg(pointer.org) : null;
}
export async function setOrgActive(org: string, active: boolean): Promise<void> {
  await updateJSON<OrgRecord>("orgs", `org/${org}`, () => { throw new Error("Organization not found"); }, (r) => ({ ...r, active }));
}
export function subscriptionPlan(subscription: Stripe.Subscription): Plan | null {
  if (subscription.items.data.length !== 1) return null;
  const item = subscription.items.data[0];
  const price = item.price;
  if (item.quantity !== 1 || price.currency !== "usd" || price.recurring?.interval !== "month" || price.recurring.interval_count !== 1) return null;
  return PLANS.find((p) => price.unit_amount === p.priceUsd * 100) ?? null;
}
export async function syncSubscription(subscription: Stripe.Subscription): Promise<void> {
  const customer = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
  const org = await getOrgByCustomer(customer);
  if (!org || org.stripe_subscription !== subscription.id) return;
  const plan = subscriptionPlan(subscription);
  await updateJSON<OrgRecord>("orgs", `org/${org.org}`, () => org, (current) => ({
    ...current, plan: plan?.id ?? current.plan,
    active: !!plan && ["active", "trialing"].includes(subscription.status),
  }));
}
export async function resolveDynamicCode(code: string): Promise<Session | null> {
  const pointer = await store("orgs").get(`code/${code.trim()}`, { type: "json" }) as { org: string } | null;
  if (!pointer) return null;
  const record = await getOrg(pointer.org);
  const plan = record && getPlan(record.plan);
  return record?.active && plan ? { org: record.org, user: record.email, role: "owner", limit: plan.monthlyItems, source: "billing" } : null;
}
