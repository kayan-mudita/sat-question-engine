import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { listRuns } from "@/lib/store";

export async function GET() {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const runs = await listRuns(s.org);
  return NextResponse.json({ runs });
}
