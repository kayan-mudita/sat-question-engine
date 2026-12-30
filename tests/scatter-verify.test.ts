import { expect, it } from "vitest";
import { verifyScatterAnswer } from "../lib/scatterverify";
import { verifyBatch } from "../lib/verify";
import { loadSpecPack, type Item } from "../lib/specpack";
import type { DataPlot } from "../lib/figure-spec";
// Line y = 2x + 10: at x = 5 it predicts 20, and the actual point is 29.
const figure: DataPlot = { kind: "data_plot", type: "scatter", bestFit: { type: "line", anchors: [[0, 10], [10, 30]] },
  points: [{ x: 1, y: 11 }, { x: 3, y: 17 }, { x: 5, y: 29 }, { x: 8, y: 25 }] };
const base: Item = { item_id: "q", type_tag: "residual", format: "MC", tier: "Medium", figure,
  stem: "The scatterplot shows a line of best fit. What is the residual for the student who studied 5 hours?",
  options: { A: "3", B: "6", C: "9", D: "12" }, key: "C" };
const check = (changes: Partial<Item>) => verifyScatterAnswer({ ...base, ...changes });
it("catches the live defect: a residual of 9 keyed as 6", async () => {
  expect(check({})).toBe("");
  expect(check({ key: "B" })).toContain("matches C");
  const [good, bad] = await verifyBatch([base, { ...base, item_id: "q2", key: "B" }], loadSpecPack("psda-two-variable-data")!);
  expect(good.qa?.checks?.find((c) => c.checker === "scatterplot")?.status).toBe("confirmed");
  expect(bad.qa?.verification).toBe("failed");
});
it("keeps the sign of a residual", () => {
  const options = { A: "-9", B: "-1", C: "1", D: "9" };
  const stem = "What is the residual for the point at $x = 8$?"; // 25 - 26 = -1
  expect(check({ stem, options, key: "B" })).toBe("");
  expect(check({ stem, options, key: "C" })).toContain("matches B");
  expect(check({ stem: "What is the absolute value of the residual at $x = 8$?", options, key: "C" })).toBe("");
});
it("reads predicted values and actual-versus-predicted gaps, including currency", () => {
  const stem = "Based on the line of best fit, what is the predicted score for a student who studied 5 hours?";
  const options = { A: "$\\$15$", B: "$\\$20$", C: "$\\$25$", D: "$\\$29$" };
  expect(check({ stem, options, key: "B" })).toBe("");
  expect(check({ stem, options, key: "D" })).toContain("matches B");
  expect(check({ stem: "For the student who studied 5 hours, how much greater is the actual score than the score predicted by the line of best fit?" })).toBe("");
});
it("uses a least-squares line to reject but never to confirm", () => {
  const linear: DataPlot = { ...figure, bestFit: true, points: [{ x: 1, y: 12 }, { x: 3, y: 16 }, { x: 5, y: 20 }, { x: 8, y: 26 }] };
  const stem = "Using the line of best fit, what is the predicted value when $x = 5$?";
  const options = { A: "10", B: "15", C: "20", D: "25" };
  expect(check({ figure: linear, stem, options, key: "C" })).toBeNull();
  expect(check({ figure: linear, stem, options, key: "D" })).toContain("matches C");
});
it.each([
  ["slope questions", "For the line of best fit, what is the predicted increase in score for each additional 1 hour?"],
  ["reversed questions", "At what x does the line of best fit predict 5?"],
  ["two named points", "What is the difference between the actual and predicted values at x = 3 and x = 5?"],
  ["comparing two predictions", "How much greater is the value predicted by the line of best fit at 5 hours than at 4 hours?"],
  ["unnamed points", "What is the residual for the student with the highest score?"],
  ["unrelated questions", "Which best describes the association shown for the 5 students?"],
])("abstains on %s", (_, stem) => { expect(check({ stem, key: "A" })).toBeNull(); });
it("does not mistake an equation's coefficients for the queried point", () => {
  expect(check({ stem: "The line of best fit is $y = 5x + 3$. What value does it predict for 7 hours?", key: "A" })).toBeNull();
});
it("abstains on curves, word options and typed answers", () => {
  expect(check({ figure: { ...figure, bestFit: { type: "curve" } }, key: "A" })).toBeNull();
  expect(check({ options: { A: "Low", B: "Mid", C: "High", D: "None" }, key: "A" })).toBeNull();
  expect(check({ format: "SPR", options: undefined, key: "6" })).toBeNull();
});
