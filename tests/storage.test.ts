import { beforeEach, expect, it, vi } from "vitest";
import { memory, resetMemory } from "./memory";
import { reserveUsage, finishUsage, metered } from "../lib/quota";
import { deposit, withdraw } from "../lib/itembank";
import { provisionOrg, getOrgByCheckout, getOrg } from "../lib/billing";
import { VERIFIER_VERSION } from "../lib/verify";
import type { Item } from "../lib/specpack";
const session = { org: "tenant", user: "user", role: "owner" as const, limit: 1 };
beforeEach(() => resetMemory());
it("atomically prevents concurrent requests exceeding the quota", async () => {
  const results = await Promise.allSettled([reserveUsage(session, 1, "request-a", "a"), reserveUsage(session, 1, "request-b", "b")]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
});
it("settles once, replays completed output, and never regenerates an idempotent retry", async () => {
  const operation = vi.fn(async () => ({ items: ["question"] }));
  expect(await metered(session, "request-a", "same", 1, operation)).toEqual({ items: ["question"] });
  expect(await metered(session, "request-a", "same", 1, operation)).toEqual({ items: ["question"] });
  expect(operation).toHaveBeenCalledTimes(1);
  await expect(metered(session, "request-a", "different", 1, operation)).rejects.toThrow("different parameters");
});
it("releases a known failed operation and propagates storage outages", async () => {
  const ticket = await reserveUsage(session, 1, "request-a", "a");
  await finishUsage(ticket, 0); await finishUsage(ticket, 0);
  await expect(reserveUsage(session, 1, "request-b", "b")).resolves.toBeDefined();
  memory.failKey = `usage:other/${new Date().toISOString().slice(0, 7)}`;
  await expect(reserveUsage({ ...session, org: "other" }, 1, "request-c", "c")).rejects.toThrow("outage");
});
it("serves a pool item only once under concurrent withdrawal", async () => {
  const item: Item = { item_id: "q1", format: "SPR", tier: "Easy", type_tag: "solve", stem: "What is one plus one?", key: "2", qa: { verification: "confirmed", verify_pass: true, verifier_version: VERIFIER_VERSION } };
  expect(await deposit("algebra", [item])).toBe(1);
  const results = await Promise.all([withdraw("algebra", 1), withdraw("algebra", 1)]);
  expect(results.flat()).toHaveLength(1);
});
it("does not put unverified questions in the vetted pool", async () => {
  expect(await deposit("algebra", [{ item_id: "q1", format: "SPR", tier: "Easy", type_tag: "solve", stem: "What is one plus one?", key: "2" }])).toBe(0);
});
it("provisions once under concurrency and repairs an interrupted index write", async () => {
  const args = { checkoutId: "checkout-1", name: "Same Name", email: "a@example.com", plan: "starter" as const, customer: "customer-1" };
  const records = await Promise.all(Array.from({ length: 8 }, () => provisionOrg(args)));
  expect(new Set(records.map((r) => r.org)).size).toBe(1);
  expect(new Set(records.map((r) => r.access_code)).size).toBe(1);
  expect(await getOrgByCheckout(args.checkoutId)).toEqual(records[0]);
  memory.data.delete(`orgs:code/${records[0].access_code}`);
  await provisionOrg(args);
  expect(memory.data.has(`orgs:code/${records[0].access_code}`)).toBe(true);
  expect(await getOrg(records[0].org)).toEqual(records[0]);
});

it("bounds provider retries even if every generated item is rejected", async () => {
  for (let n = 0; n < 10; n++) {
    const ticket = await reserveUsage(session, 1, `attempt-${n}`, "a");
    await finishUsage(ticket, 0);
  }
  await expect(reserveUsage(session, 1, "attempt-over", "a")).rejects.toThrow("retry budget");
});
