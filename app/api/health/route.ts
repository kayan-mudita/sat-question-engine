import buildInfo from "@/lib/build-info.json";
import { NextResponse } from "next/server";
import { listSpecPacks } from "@/lib/specpack";
import { hasKey, independentChecker, GEN_MODEL, JUDGE_MODEL } from "@/lib/anthropic";
import { copyIndex } from "@/lib/near-copy";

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
    // Reading and Writing answers, and math answers code can't work out, need this second model.
    rw_judge: process.env.SAT_RW_JUDGE !== "0",
    judge_model: JUDGE_MODEL,
    independent_judge: independentChecker(GEN_MODEL, JUDGE_MODEL),
    near_copy_index: !!copyIndex(),
  });
}
