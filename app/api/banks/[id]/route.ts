import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getBank } from "@/lib/store";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const bank = await getBank(s.org, params.id);
  if (!bank) return NextResponse.json({ error: "not found" }, { status: 404 });

  return NextResponse.json({ bank });
}
