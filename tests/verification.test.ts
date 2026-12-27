import { beforeEach, expect, it, vi } from "vitest";
import { verifyBatch } from "../lib/verify";
import { verifyStatsAnswer } from "../lib/statsverify";
import { verifyFigureAnswer } from "../lib/figverify";
import { loadSpecPack, type Item } from "../lib/specpack";
import { nearlyEqual } from "../lib/mathexpr";
import { generateJSON } from "../lib/anthropic";
vi.mock("../lib/anthropic", async (original) => ({ ...await original<typeof import("../lib/anthropic")>(), hasKey: () => true, GEN_MODEL: "test", JUDGE_MODEL: "test", generateJSON: vi.fn() }));
const meanItem: Item = { item_id: "q1", type_tag: "mean-list", format: "SPR", tier: "Medium", stem: "What is the mean of the data set 90, 100, 110?", key: "100" };
beforeEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
it("does not multiply an absolute tolerance by the target", () => {
  expect(nearlyEqual(150, 100, .5)).toBe(false);
  expect(nearlyEqual(101, 100)).toBe(false);
  expect(nearlyEqual(1000000001, 1000000000)).toBe(false);
  expect(nearlyEqual(100 + 1e-9, 100)).toBe(true);
});
it("rejects wrong SPR means and MC options when none is correct", async () => {
  expect(verifyStatsAnswer({ ...meanItem, key: "150" })).not.toBe("");
  expect(verifyStatsAnswer({ ...meanItem, format: "MC", options: { A: "80", B: "90", C: "110", D: "120" }, key: "B" })).not.toBe("");
  const [good, bad] = await verifyBatch([meanItem, { ...meanItem, item_id: "q2", key: "150" }], loadSpecPack("psda-one-variable-data")!);
  expect(good.qa?.verification).toBe("confirmed"); expect(bad.qa?.verification).toBe("failed");
});
it("does not label abstention as verified", async () => {
  const [item] = await verifyBatch([{ ...meanItem, stem: "Which number describes this situation?", key: "100" }], loadSpecPack("psda-one-variable-data")!);
  expect(item.qa?.verification).toBe("unchecked"); expect(item.qa?.verify_pass).toBeUndefined();
});
it("marks a judge outage as unavailable", async () => {
  vi.mocked(generateJSON).mockRejectedValue(new Error("provider unavailable"));
  const [item] = await verifyBatch([{ ...meanItem, format: "MC", type_tag: "main-idea", stem: "Which choice best states the central idea?", passage: "A passage for the question.", options: { A: "One", B: "Two", C: "Three", D: "Four" }, key: "A" }], loadSpecPack("rw-central-ideas-details")!);
  expect(item.qa?.verification).toBe("unavailable"); expect(item.qa?.verify_pass).toBeUndefined();
});
it("rejects malformed model output before running checkers", async () => {
  const [item] = await verifyBatch([{ ...meanItem, format: "invalid" } as unknown as Item], loadSpecPack("psda-one-variable-data")!);
  expect(item.qa?.verification).toBe("failed");
});
it("does not treat a random matching table ratio or point as answer confirmation", () => {
  const table: Item = { ...meanItem, stem: "What is the probability for the selected group?", key: "0.5", figure: { kind: "table", headers: ["A", "B"], rows: [[2, 4], [3, 6]] } };
  expect(verifyFigureAnswer(table)).toBeNull();
  expect(verifyFigureAnswer({ ...meanItem, figure: { kind: "function_graph", xRange: [-5, 5], yRange: [-5, 5], functions: [{ expr: "x" }], points: [{ x: 1, y: 1 }] } })).toBeNull();
});
