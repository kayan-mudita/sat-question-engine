import { NextResponse } from "next/server";
import { listSpecPacks } from "@/lib/specpack";

export async function GET() {
  const specs = listSpecPacks();
  return NextResponse.json({
    ok: true,
    specs: specs.length,
    gen_key: !!process.env.ANTHROPIC_API_KEY,
    verify_service: !!process.env.VERIFY_SERVICE_URL,
  });
}
