import { expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { itemsToCsv, itemsToXlsx } from "../lib/export";
import { quizToken, readQuizToken, studentBank } from "../lib/quiz-access";
import type { Bank } from "../lib/store";
const bank: Bank = { id: "bank-1", org: "tenant", name: "Reading", subsection_id: "rw-inferences", params: {}, created_at: "2026-01-01", created_by: "teacher", items: [{ item_id: "q1", type_tag: "inference", format: "MC", tier: "Medium", passage: "The required passage", stem: "What can be inferred?", options: { A: "One", B: "Two", C: "Three", D: "Four" }, key: "B", rationale: "Teacher explanation", figure: { kind: "table", headers: ["Value"], rows: [[3]] }, qa: { key_value: "secret answer" } }] };
it("preserves passages and full figure data in spreadsheet exports", async () => {
  const csv = itemsToCsv(bank.items);
  expect(csv).toContain(bank.items[0].passage);
  expect(csv).toContain('figure_json');
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await itemsToXlsx(bank.items, "Reading") as unknown as Parameters<typeof wb.xlsx.load>[0]);
  const header = wb.getWorksheet("Items")!.getRow(1).values as string[];
  expect(header).toContain("passage"); expect(header).toContain("figure_json");
});
it("does not expose keys or QA in student responses/exports", async () => {
  const response = studentBank(bank);
  expect(response.items[0]).not.toHaveProperty("key"); expect(response.items[0]).not.toHaveProperty("qa");
  expect(response.items[0]).not.toHaveProperty("rationale");
  const csv = itemsToCsv(bank.items, "student"); expect(csv).not.toContain("Teacher explanation");
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await itemsToXlsx(bank.items, "Reading", "student") as unknown as Parameters<typeof wb.xlsx.load>[0]);
  expect(wb.getWorksheet("Verification")).toBeUndefined();
  expect(wb.getWorksheet("Items")!.getRow(1).values).not.toContain("key");
});
it("limits shared quiz tokens to a bank/revision and keeps them distinct from login claims", async () => {
  vi.stubEnv("AUTH_SECRET", "test-only-secret-32-characters-long");
  const token = await quizToken(bank);
  expect(await readQuizToken(token)).toEqual({ org: bank.org, bank: bank.id, revision: bank.created_at });
  expect(await readQuizToken("invalid-token")).toBeNull();
  vi.unstubAllEnvs();
});
it("escapes CSV formula-like content", () => {
  expect(itemsToCsv([{ ...bank.items[0], stem: "=SUM(1,2)" }])).toContain("'=SUM(1,2)");
});
