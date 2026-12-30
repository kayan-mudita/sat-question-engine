import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { memory, resetMemory } from "./memory";
import { claimUnseen, getSeen, itemFingerprint } from "../lib/seen-items";
import { bankLevel, deposit } from "../lib/itembank";
import { VERIFIER_VERSION } from "../lib/verify";
import { generateJSON } from "../lib/anthropic";
import { POST } from "../app/api/generate/route";
import { POST as REPLACE } from "../app/api/generate/item/route";
import type { Item } from "../lib/specpack";
vi.mock("../lib/auth", () => ({ editorSession: async () => ({ org: "tenant", user: "user", role: "owner", limit: 100 }) }));
vi.mock("../lib/anthropic", async (original) => ({ ...await original<typeof import("../lib/anthropic")>(), hasKey: () => true, GEN_MODEL: "test", JUDGE_MODEL: "test", generateJSON: vi.fn() }));
beforeEach(() => { resetMemory(); vi.clearAllMocks(); });
const skill = "alg-linear-eq-one-var";
const item: Item = { item_id: "q", type_tag: "solve-basic", tier: "Medium", format: "MC", stem: "What value of $x$ satisfies $x+1=3$?", options: { A: "1", B: "2", C: "3", D: "4" }, key: "B" };
const generate = async (id: string) => JSON.parse((await (await POST(new NextRequest("http://localhost/api/generate", { method: "POST",
  headers: { "content-type": "application/json", "idempotency-key": id },
  body: JSON.stringify({ subsection_id: skill, count: 1, constraints: { tiers: ["Medium"], formats: ["MC"], type_tags: ["solve-basic"] } }) }))).text()).trim());
it("ignores spacing and answer order but not numbers, symbols or figures", () => {
  const same = itemFingerprint(item);
  expect(itemFingerprint({ ...item, item_id: "other", stem: ` ${item.stem.replace("What value", "What  value")}`, options: { A: "4", B: "3", C: "2", D: "1" }, key: "C" })).toBe(same);
  expect(itemFingerprint({ ...item, stem: item.stem.replace("+1", "+2") })).not.toBe(same);
  expect(itemFingerprint({ ...item, stem: "Solve $x<3$" })).not.toBe(itemFingerprint({ ...item, stem: "Solve $x>3$" }));
  const plot = (y: number): Item => ({ ...item, figure: { kind: "data_plot", type: "scatter", points: [{ x: 1, y }] } });
  expect(itemFingerprint(plot(1))).not.toBe(itemFingerprint(plot(2)));
});
it("gives a question to only one of several simultaneous requests", async () => {
  const results = await Promise.all([1, 2, 3, 4].map(() => claimUnseen("tenant", skill, [item])));
  expect(results.flat()).toHaveLength(1);
  expect(await claimUnseen("another", skill, [item])).toHaveLength(1);
});
it("keeps only the most recent questions", async () => {
  const many = Array.from({ length: 805 }, (_, i) => ({ ...item, stem: `Question ${i}` }));
  await claimUnseen("tenant", skill, many);
  await claimUnseen("tenant", skill, [item]);
  const seen = await getSeen("tenant", skill);
  expect(seen.size).toBe(800); expect(seen.has(itemFingerprint(item))).toBe(true);
});
it("drops a repeated live question without billing it, then accepts a new one", async () => {
  vi.mocked(generateJSON).mockResolvedValue(JSON.stringify([item]));
  expect((await generate("request-one-1")).items).toHaveLength(1);
  const repeat = await generate("request-two-2");
  expect(repeat.items).toHaveLength(0); expect(repeat.shortfall).toBe(true);
  vi.mocked(generateJSON).mockResolvedValue(JSON.stringify([{ ...item, stem: "What value of $x$ satisfies $x+1=4$?", key: "C" }]));
  expect((await generate("request-three-3")).items).toHaveLength(1);
  expect([...memory.data].find(([k]) => k.startsWith("usage:"))?.[1].value.items).toBe(2);
});
it("applies to replacement questions too", async () => {
  vi.mocked(generateJSON).mockResolvedValue(JSON.stringify([item]));
  const replace = (id: string) => REPLACE(new NextRequest("http://localhost/api/generate/item", { method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": id }, body: JSON.stringify({ subsection_id: skill, tier: "Medium", type_tag: "solve-basic", like: item }) }));
  expect((await replace("replace-one-1")).status).toBe(200);
  expect((await replace("replace-two-2")).status).toBe(422);
});
it("leaves an already-seen pool question for other organizations", async () => {
  await claimUnseen("tenant", skill, [item]);
  await deposit(skill, [{ ...item, qa: { verification: "confirmed", verify_pass: true, verifier_version: VERIFIER_VERSION } }]);
  vi.mocked(generateJSON).mockResolvedValue(JSON.stringify([{ ...item, stem: "What value of $x$ satisfies $x+1=4$?", key: "C" }]));
  expect((await generate("request-pool-1")).items[0].stem).toContain("=4");
  expect(await bankLevel(skill)).toBe(1);
});
it("still serves a question when history cannot be saved", async () => {
  vi.mocked(generateJSON).mockResolvedValue(JSON.stringify([item]));
  memory.failKey = `seen:tenant/${skill}`;
  const result = await generate("request-fail-1");
  expect(result.items).toHaveLength(1); expect(result.warnings).toContain("Question history could not be saved");
});
