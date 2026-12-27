import { NextRequest, NextResponse } from "next/server";
import { resolveCode, mintSession } from "@/lib/auth";
import { resolveDynamicCode } from "@/lib/billing";

export async function POST(req: NextRequest) {
  let code: unknown;
  try {
    code = req.headers.get("content-type")?.includes("application/json")
      ? (await req.json()).code : (await req.formData()).get("code");
  } catch { return NextResponse.json({ error: "Invalid sign-in request" }, { status: 400 }); }
  if (typeof code !== "string" || !code.trim() || code.length > 256) {
    return NextResponse.redirect(new URL("/login?e=1", req.url), 303);
  }
  const session = resolveCode(code) ?? await resolveDynamicCode(code);
  if (!session) return NextResponse.redirect(new URL("/login?e=1", req.url), 303);
  const token = await mintSession(session);
  const res = NextResponse.redirect(new URL("/generate", req.url), 303);
  res.cookies.set("sat_session", token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return res;
}
