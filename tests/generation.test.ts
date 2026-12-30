import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { resetMemory } from "./memory";
import { generationPlan } from "../lib/generation-plan";
import { generateItems } from "../lib/generation";
import { loadSpecPack } from "../lib/specpack";
import { generateJSON } from "../lib/anthropic";
import { POST } from "../app/api/generate/route";
vi.mock("../lib/auth", () => ({ editorSession: async () => ({ org: "tenant", user: "user", role: "owner", limit: 100 }) }));
vi.mock("../lib/anthropic", async (original) => ({ ...await original<typeof import("../lib/anthropic")>(), hasKey: () => true, GEN_MODEL: "test", JUDGE_MODEL: "test", generateJSON: vi.fn() }));
beforeEach(() => { resetMemory(); vi.clearAllMocks(); });
const item = { item_id: "q", type_tag: "solve-basic", tier: "Medium", format: "MC", stem: "What value of $x$ satisfies $x+1=3$?", options: { A: "1", B: "2", C: "3", D: "4" }, key: "B" };
it("allocates a complete mixed batch before one-item requests", () => {
  const plan = generationPlan(10, { easy: 25, medium: 50, hard: 25 }, 70);
  expect(plan.filter((p) => p.format === "MC")).toHaveLength(7);
  expect(plan.filter((p) => p.tier === "Medium")).toHaveLength(5);
  expect(new Set(plan.map((p) => p.tier)).size).toBe(3);
  expect(generationPlan(10, { easy: 25, medium: 50, hard: 25 }, 0, true).every((p) => p.format === "MC")).toBe(true);
});
it("uses the same failed-answer rejection for regeneration", async () => {
  vi.mocked(generateJSON).mockResolvedValue(JSON.stringify([{ ...item, key: "D" }]));
  expect(await generateItems(loadSpecPack("alg-linear-eq-one-var")!, { count: 1 })).toHaveLength(0);
});
it("reports shortfalls, confirms answers, and replays without another provider request", async () => {
  vi.mocked(generateJSON).mockResolvedValue(JSON.stringify([item]));
  const request = () => new NextRequest("http://localhost/api/generate", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": "request-test-1" }, body: JSON.stringify({ subsection_id: "alg-linear-eq-one-var", count: 3, constraints: { tiers: ["Medium"], formats: ["MC"], type_tags: ["solve-basic"] } }) });
  const one = JSON.parse((await (await POST(request())).text()).trim());
  const two = JSON.parse((await (await POST(request())).text()).trim());
  expect(one.items).toHaveLength(1); expect(one.requested).toBe(1); expect(two).toEqual(one);
  expect(generateJSON).toHaveBeenCalledTimes(1);
});
it("rejects path traversal and malformed mixes before generation", async () => {
  const response = await POST(new NextRequest("http://localhost/api/generate", { method: "POST", body: JSON.stringify({ subsection_id: "../package" }) }));
  expect(response.status).toBe(400); expect(generateJSON).not.toHaveBeenCalled();
});
