import { NextRequest, NextResponse } from "next/server";
import { editorSession } from "@/lib/auth";
import { validId } from "@/lib/item-validation";
import { getBank } from "@/lib/store";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await editorSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!validId(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  const bank = await getBank(s.org, id);
  if (!bank) return NextResponse.json({ error: "not found" }, { status: 404 });

  return NextResponse.json({ bank });
}
