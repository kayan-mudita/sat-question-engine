import ExcelJS from "exceljs";
import type { Item } from "./specpack";
export type ExportEdition = "teacher" | "student";
function content(item: Item): Record<string, string> {
  return {
    item_id: item.item_id, subsection_id: item.subsection_id ?? "", type_tag: item.type_tag,
    format: item.format, tier: item.tier, passage: item.passage ?? "", attribution: item.attribution ?? "",
    stem: item.stem, option_A: item.options?.A ?? "", option_B: item.options?.B ?? "",
    option_C: item.options?.C ?? "", option_D: item.options?.D ?? "",
    figure_json: item.figure ? JSON.stringify(item.figure) : "",
    option_figures_json: item.optionFigures ? JSON.stringify(item.optionFigures) : "",
  };
}
function rows(items: Item[], edition: ExportEdition) {
  return items.map((item) => ({ ...content(item), ...(edition === "teacher" ? { key: item.key, spr_accepted_forms: item.spr_accepted_forms ?? "", rationale: item.rationale ?? "" } : {}) }));
}
export async function itemsToXlsx(items: Item[], subsection: string, edition: ExportEdition = "teacher"): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "SAT Question Engine";
  workbook.title = subsection;
  const sheet = workbook.addWorksheet("Items");
  const data = rows(items, edition);
  sheet.columns = Object.keys(data[0] ?? {}).map((key) => ({ header: key, key, width: ["passage", "stem", "figure_json", "option_figures_json", "rationale"].includes(key) ? 65 : 24 }));
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.addRows(data);
  sheet.eachRow((row) => { row.eachCell((cell) => { cell.alignment = { wrapText: true, vertical: "top" }; }); });
  sheet.getRow(1).font = { bold: true };
  const notes = workbook.addWorksheet("Read me");
  notes.getCell("A1").value = `${edition === "teacher" ? "Teacher" : "Student"} data export`;
  notes.getCell("A2").value = "Passages and complete figure specifications are preserved. For rendered diagrams and print-ready questions, use Worksheet / Teacher PDF in the app.";
  notes.getColumn(1).width = 100;
  notes.getCell("A2").alignment = { wrapText: true };
  if (edition === "teacher") {
    const qa = workbook.addWorksheet("Verification");
    qa.columns = [{ header: "item_id", key: "item_id", width: 30 }, { header: "status", key: "status", width: 24 }, { header: "notes", key: "notes", width: 80 }];
    qa.addRows(items.map((item) => ({ item_id: item.item_id, status: item.qa?.verification ?? "unchecked", notes: item.qa?.verify_notes?.join("; ") ?? "" })));
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
export function itemsToCsv(items: Item[], edition: ExportEdition = "teacher"): string {
  const data = rows(items, edition);
  const headers = Object.keys(data[0] ?? {});
  const cell = (value: string) => {
    // CSV quoting alone does not stop spreadsheet formula interpretation.
    const safe = /^[\s]*[=+@-]/.test(value) ? `'${value}` : value;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  return [headers.map(cell).join(","), ...data.map((row) => headers.map((key) => cell((row as Record<string, string>)[key])).join(","))].join("\n");
}
