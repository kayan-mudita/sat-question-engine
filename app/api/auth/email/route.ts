import { NextRequest, NextResponse } from "next/server";
import { cookieConfig, emailAddress, enter, identityCookie, LimitError, sameSite, sendCode, signIdentity, verifyCode } from "@/lib/customer";

export async function POST(req: NextRequest) {
  if (!sameSite(req)) return Response.json({ error: "Please reload the page." }, { status: 403 });
  const body = await req.json().catch(() => null);
  const email = emailAddress(body?.email);
  if (!email) return Response.json({ error: "Enter a valid email address." }, { status: 400 });
  try {
    if (body.code === undefined) {
      await sendCode(email, req.headers.get("x-nf-client-connection-ip"));
      return Response.json({ sent: true });
    }
    if (typeof body.code !== "string" || !await verifyCode(email, body.code)) {
      return Response.json({ error: "Invalid or expired code. Try the newest code or request another." }, { status: 400 });
    }
    const res = NextResponse.json({ next: "/plans" });
    res.cookies.delete("sat_session");
    res.cookies.set(identityCookie, await signIdentity(email), cookieConfig);
    await enter(res, email);
    return res;
  } catch (e) {
    if (e instanceof LimitError) return Response.json({ error: "Too many requests. Wait a minute before trying again, or use the latest code." }, { status: 429 });
    console.error("Email sign-in unavailable");
    return Response.json({ error: "Email sign-in is temporarily unavailable. Please try again later." }, { status: 503 });
  }
}
