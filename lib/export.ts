import ExcelJS from "exceljs";
import type { Item } from "./specpack";

// ── helpers ───────────────────────────────────────────────────────────────────

function safeStr(v: unknown): string {
  if (v == null) return "";
  return String(v);
}

function distractorArchetypes(item: Item): string {
  const da = item.qa?.distractor_archetypes;
  if (!da) return "";
  return Object.entries(da)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
}

function applyHeaderStyle(row: ExcelJS.Row) {
  row.eachCell((cell) => {
    cell.font = { bold: true };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE9ECF5" },
    };
    cell.alignment = { vertical: "middle", horizontal: "left" };
  });
}

// ── itemsToXlsx ──────────────────────────────────────────────────────────────

export async function itemsToXlsx(
  items: Item[],
  subsection: string
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "SAT Question Engine";
  wb.created = new Date();

  // ── Sheet 1: Items (student-facing, key-only per output_schema) ───────────
  const wsItems = wb.addWorksheet("Items");

  wsItems.columns = [
    { header: "item_id",          key: "item_id",          width: 14 },
    { header: "type_tag",         key: "type_tag",         width: 18 },
    { header: "format",           key: "format",           width: 8  },
    { header: "tier",             key: "tier",             width: 10 },
    { header: "stem",             key: "stem",             width: 60 },
    { header: "option_A",         key: "option_A",         width: 40 },
    { header: "option_B",         key: "option_B",         width: 40 },
    { header: "option_C",         key: "option_C",         width: 40 },
    { header: "option_D",         key: "option_D",         width: 40 },
    { header: "key",              key: "key",              width: 8  },
    { header: "spr_accepted_forms", key: "spr_accepted_forms", width: 22 },
  ];

  applyHeaderStyle(wsItems.getRow(1));
  wsItems.views = [{ state: "frozen", ySplit: 1 }];

  for (const item of items) {
    const row = wsItems.addRow({
      item_id:           item.item_id,
      type_tag:          item.type_tag,
      format:            item.format,
      tier:              item.tier,
      stem:              item.stem,
      option_A:          item.options?.A ?? "",
      option_B:          item.options?.B ?? "",
      option_C:          item.options?.C ?? "",
      option_D:          item.options?.D ?? "",
      key:               item.key,
      spr_accepted_forms: item.spr_accepted_forms ?? "",
    });
    // wrap long text cells
    (["stem", "option_A", "option_B", "option_C", "option_D"] as const).forEach(
      (col) => {
        row.getCell(col).alignment = { wrapText: true, vertical: "top" };
      }
    );
  }

  // ── Sheet 2: Answer Key ───────────────────────────────────────────────────
  const wsKey = wb.addWorksheet("Answer Key");

  wsKey.columns = [
    { header: "item_id",           key: "item_id",           width: 14 },
    { header: "key",               key: "key",               width: 8  },
    { header: "spr_accepted_forms", key: "spr_accepted_forms", width: 22 },
    { header: "rationale",         key: "rationale",         width: 80 },
  ];

  applyHeaderStyle(wsKey.getRow(1));
  wsKey.views = [{ state: "frozen", ySplit: 1 }];

  for (const item of items) {
    const row = wsKey.addRow({
      item_id:            item.item_id,
      key:                item.key,
      spr_accepted_forms: item.spr_accepted_forms ?? "",
      rationale:          item.rationale ?? "",
    });
    row.getCell("rationale").alignment = { wrapText: true, vertical: "top" };
    wsKey.getColumn("rationale").width = 80;
  }

  // ── Sheet 3: QA ──────────────────────────────────────────────────────────
  const wsQA = wb.addWorksheet("QA");

  wsQA.columns = [
    { header: "item_id",              key: "item_id",              width: 14 },
    { header: "tier",                 key: "tier",                 width: 10 },
    { header: "rubric_score",         key: "rubric_score",         width: 14 },
    { header: "verify_pass",          key: "verify_pass",          width: 13 },
    { header: "verify_notes",         key: "verify_notes",         width: 60 },
    { header: "distractor_archetypes", key: "distractor_archetypes", width: 55 },
  ];

  applyHeaderStyle(wsQA.getRow(1));
  wsQA.views = [{ state: "frozen", ySplit: 1 }];

  for (const item of items) {
    const qa = item.qa ?? {};
    const notes = Array.isArray(qa.verify_notes)
      ? qa.verify_notes.join("; ")
      : safeStr(qa.verify_notes);

    const row = wsQA.addRow({
      item_id:               item.item_id,
      tier:                  item.tier,
      rubric_score:          qa.rubric_score ?? "",
      verify_pass:           qa.verify_pass == null ? "" : String(qa.verify_pass),
      verify_notes:          notes,
      distractor_archetypes: distractorArchetypes(item),
    });
    (["verify_notes", "distractor_archetypes"] as const).forEach((col) => {
      row.getCell(col).alignment = { wrapText: true, vertical: "top" };
    });
  }

  // ── Add subsection metadata to workbook properties ────────────────────────
  wb.title = subsection;

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

// ── itemsToCsv ────────────────────────────────────────────────────────────────

export function itemsToCsv(items: Item[]): string {
  const headers = [
    "item_id",
    "type_tag",
    "format",
    "tier",
    "stem",
    "option_A",
    "option_B",
    "option_C",
    "option_D",
    "key",
    "spr_accepted_forms",
  ];

  function csvCell(v: unknown): string {
    const s = safeStr(v);
    // Quote if contains comma, newline, or double-quote
    if (s.includes(",") || s.includes("\n") || s.includes('"')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  const rows: string[] = [headers.join(",")];

  for (const item of items) {
    rows.push(
      [
        item.item_id,
        item.type_tag,
        item.format,
        item.tier,
        item.stem,
        item.options?.A ?? "",
        item.options?.B ?? "",
        item.options?.C ?? "",
        item.options?.D ?? "",
        item.key,
        item.spr_accepted_forms ?? "",
      ]
        .map(csvCell)
        .join(",")
    );
  }

  return rows.join("\n");
}
