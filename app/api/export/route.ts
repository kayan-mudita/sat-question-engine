import { NextRequest, NextResponse } from "next/server";
import { editorSession } from "@/lib/auth";
import type { Item } from "@/lib/specpack";
import { itemsToXlsx, itemsToCsv } from "@/lib/export";
import { getBank } from "@/lib/store";
import { studentReady } from "@/lib/item-validation";

const UNCONFIRMED = { error: "Some questions haven't been confirmed. Recheck or remove them before making a student copy." };

interface ExportBody {
  items: Item[];
  format: "xlsx" | "csv";
  subsection?: string;
  edition?: "teacher" | "student";
}

function safeFilename(subsection?: string, ext = "xlsx"): string {
  const base = subsection
    ? subsection.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
    : "sat-items";
  return `${base}.${ext}`;
}

// GET /api/export?id=<bankId>&format=xlsx|csv — export a saved bank by id.
export async function GET(req: NextRequest) {
  const session = await editorSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  const format = (url.searchParams.get("format") as "xlsx" | "csv") || "xlsx";
  const edition = url.searchParams.get("edition") === "student" ? "student" : "teacher";
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  const bank = await getBank(session.org, id);
  if (!bank) return NextResponse.json({ error: "bank not found" }, { status: 404 });

  if (edition === "student" && !bank.items.every(studentReady)) return NextResponse.json(UNCONFIRMED, { status: 409 });

  if (format === "csv") {
    const csv = itemsToCsv(bank.items, edition);
    return new NextResponse(csv, {
      status: 200,
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${safeFilename(bank.name, "csv")}"` },
    });
  }
  const buffer = await itemsToXlsx(bank.items, bank.name || bank.subsection_id, edition);
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${safeFilename(bank.name, "xlsx")}"`,
    },
  });
}

export async function POST(req: NextRequest) {
  const session = await editorSession();
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: Partial<ExportBody>;
  try {
    body = (await req.json()) as Partial<ExportBody>;
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }

  const { items, format, subsection } = body;
  const edition = body.edition === "student" ? "student" : "teacher";

  if (!items || !Array.isArray(items) || items.length === 0) {
    return NextResponse.json({ error: "items array is required and must not be empty" }, { status: 400 });
  }
  if (edition === "student" && !items.every(studentReady)) return NextResponse.json(UNCONFIRMED, { status: 409 });
  if (format !== "xlsx" && format !== "csv") {
    return NextResponse.json({ error: 'format must be "xlsx" or "csv"' }, { status: 400 });
  }

  if (format === "xlsx") {
    let buffer: Buffer;
    try {
      buffer = await itemsToXlsx(items, subsection ?? "SAT Items", edition);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "xlsx generation failed";
      return NextResponse.json({ error: msg }, { status: 500 });
    }

    const filename = safeFilename(subsection, "xlsx");
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  // csv
  let csv: string;
  try {
    csv = itemsToCsv(items, edition);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "csv generation failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }

  const filename = safeFilename(subsection, "csv");
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
