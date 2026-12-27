import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { resetMemory } from "./memory";
import { POST } from "../app/api/stripe/webhook/route";
import { billingConfigured, subscriptionPlan, provisionOrg, syncSubscription, getOrg } from "../lib/billing";
import { canManagePool } from "../lib/auth";
import type Stripe from "stripe";
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
beforeEach(() => { resetMemory(); vi.unstubAllEnvs(); });
it("requires a webhook secret even when an API key is present", async () => {
  vi.stubEnv("STRIPE_SECRET_KEY", "test-key"); vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");
  expect(billingConfigured()).toBe(false);
  expect((await POST(new NextRequest("https://example.test/api/stripe/webhook", { method: "POST", body: "{}" }))).status).toBe(503);
});
it("rejects unsigned webhook bodies", async () => {
  vi.stubEnv("STRIPE_SECRET_KEY", "test-key"); vi.stubEnv("STRIPE_WEBHOOK_SECRET", "test-secret");
  expect((await POST(new NextRequest("https://example.test/api/stripe/webhook", { method: "POST", body: "{}" }))).status).toBe(400);
});
it("restricts pool administration independently of customer ownership", () => {
  const owner = { org: "tenant", user: "customer", role: "owner" as const, limit: 500, source: "billing" as const };
  expect(canManagePool(owner)).toBe(false);
  vi.stubEnv("BANK_ADMIN_USERS", "operator");
  expect(canManagePool({ ...owner, user: "operator" })).toBe(true);
});
it("synchronizes plan limits and subscription cancellation", async () => {
  const org = await provisionOrg({ checkoutId: "checkout", email: "test@example.com", name: "Test", plan: "starter", customer: "cus-1", subscription: "sub-1" });
  const sub = { id: "sub-1", customer: "cus-1", status: "active", items: { data: [{ quantity: 1, price: { unit_amount: 14900, currency: "usd", recurring: { interval: "month", interval_count: 1 } } }] } } as unknown as Stripe.Subscription;
  expect(subscriptionPlan(sub)?.id).toBe("pro");
  await syncSubscription(sub); expect((await getOrg(org.org))?.plan).toBe("pro");
  await syncSubscription({ ...sub, status: "canceled" }); expect((await getOrg(org.org))?.active).toBe(false);
});
