import { NextRequest, NextResponse } from "next/server";
import { resolveCode, mintSession } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  const code = (form?.get("code") as string) || (await req.json().catch(() => ({})))?.code;
  if (!code) return NextResponse.redirect(new URL("/login?e=1", req.url));
  const session = resolveCode(String(code));
  if (!session) return NextResponse.redirect(new URL("/login?e=1", req.url));
  const token = await mintSession(session);
  const res = NextResponse.redirect(new URL("/generate", req.url));
  res.cookies.set("sat_session", token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return res;
}
