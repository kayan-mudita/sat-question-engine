// Stripe billing portal for the signed-in owner of a dynamically provisioned org.
import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { billingConfigured, getOrg, stripe } from "@/lib/billing";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (session.role !== "owner") return Response.json({ error: "owner only" }, { status: 403 });
  if (!billingConfigured()) return Response.json({ error: "billing not configured" }, { status: 503 });
  const rec = await getOrg(session.org);
  if (!rec?.stripe_customer) return Response.json({ error: "no billing on this org" }, { status: 404 });
  const portal = await stripe().billingPortal.sessions.create({
    customer: rec.stripe_customer,
    return_url: `${req.nextUrl.origin}/account`,
  });
  return Response.redirect(portal.url, 303);
}
