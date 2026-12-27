import buildInfo from "@/lib/build-info.json";
import { NextResponse } from "next/server";
import { listSpecPacks } from "@/lib/specpack";
import { hasKey, GEN_MODEL } from "@/lib/anthropic";

// Health reports live runtime config (env-var presence), so it must never be
// statically prerendered or edge-cached — always execute per request.
export const dynamic = "force-dynamic";

export async function GET() {
  const specs = listSpecPacks();
  return NextResponse.json({
    ok: true,
    revision: buildInfo.revision,
    auth_configured: !!process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 32,
    specs: specs.length,
    gen_key: hasKey(),
    model: GEN_MODEL,
    verify_service: !!process.env.VERIFY_SERVICE_URL,
  });
}
