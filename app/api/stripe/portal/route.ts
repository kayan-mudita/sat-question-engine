import { appOrigin } from "@/lib/customer";
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { billingConfigured, getOrg, stripe } from "@/lib/billing";
import { identity, membership, sameSite } from "@/lib/customer";

export async function POST(req: NextRequest) {
  if (!sameSite(req)) return new Response("Forbidden", { status: 403 });
  const session = await getSession();
  const email = await identity();
  if (session && session.role !== "owner") return new Response("Owner only", { status: 403 });
  const back = session ? "/learn?tab=account" : "/plans";
  try {
    const rec = session?.source === "billing" ? await getOrg(session.org) : email && await membership(email);
    if (rec && rec.stripe_customer && billingConfigured()) {
      const portal = await stripe().billingPortal.sessions.create({
        customer: rec.stripe_customer, return_url: appOrigin(req) + back,
      });
      return NextResponse.redirect(portal.url, 303);
    }
  } catch { console.error("Billing portal unavailable"); }
  return NextResponse.redirect(new URL(back + (session ? "&billing=error" : "?billing=error"), appOrigin(req)), 303);
}
