import { NextResponse } from "next/server";
import { listSpecPacks } from "@/lib/specpack";
import { hasKey, GEN_MODEL } from "@/lib/anthropic";

export async function GET() {
  const specs = listSpecPacks();
  return NextResponse.json({
    ok: true,
    specs: specs.length,
    gen_key: hasKey(),
    model: GEN_MODEL,
    verify_service: !!process.env.VERIFY_SERVICE_URL,
  });
}
