import { NextRequest, NextResponse } from "next/server";
import { identity, enter, sameSite } from "@/lib/customer";

// Only the signed webhook can connect an order to an account. No URL credential.
export async function POST(req: NextRequest) {
  const email = await identity();
  if (!email || !sameSite(req)) return Response.json({ error: "Sign in again to continue." }, { status: 401 });
  const res = NextResponse.json({ next: "/dashboard" });
  if (await enter(res, email)) return res;
  return Response.json({ pending: true }, { status: 202 });
}
