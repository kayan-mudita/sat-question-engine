import { NextResponse } from "next/server";
import { listSpecPacks } from "@/lib/specpack";

export async function GET() {
  return NextResponse.json({ specs: listSpecPacks() });
}
