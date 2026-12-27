import { appOrigin } from "@/lib/customer";
import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const res = NextResponse.redirect(new URL("/login", appOrigin(req)), 303);
  res.cookies.delete("sat_identity");
  res.cookies.delete("sat_session");
  return res;
}
