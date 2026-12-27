import { NextResponse } from "next/server";
import { editorSession } from "@/lib/auth";
import { getUsage } from "@/lib/store";

export async function GET() {
  const s = await editorSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const used = await getUsage(s.org);
  const month = new Date().toISOString().slice(0, 7); // YYYY-MM

  return NextResponse.json({
    org: s.org,
    user: s.user,
    role: s.role,
    used,
    limit: s.limit,
    month,
  });
}
