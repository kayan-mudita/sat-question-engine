import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { authSecret, validSession } from "./lib/session-config";

const PUBLIC = ["/students","/parents","/tutors","/join","/api/join","/engine","/plans", "/api/auth/email", "/api/auth/continue", "/api/auth/logout", "/api/stripe/portal", "/art", "/icon.svg", "/login", "/api/auth/login", "/_next", "/favicon", "/api/health", "/signup", "/api/stripe/checkout", "/api/stripe/webhook", "/quiz", "/api/quiz", "/api/attempts"];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname === "/" || PUBLIC.some((p) => (pathname === p || pathname.startsWith(`${p}/`)))) return NextResponse.next();

  const token = req.cookies.get("sat_session")?.value;
  if (!token) return redirectLogin(req);
  try {
    const { payload } = await jwtVerify(token, authSecret(), { algorithms: ["HS256"] });
    if (!validSession(payload)) return redirectLogin(req);
    return NextResponse.next();
  } catch {
    return redirectLogin(req);
  }
}

function redirectLogin(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith("/api/")) return new NextResponse("Unauthorized", { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
