// Create a Stripe Checkout session for a plan. Uses inline price_data so no dashboard
// product setup is required (works immediately in test mode).
import { NextRequest } from "next/server";
import { billingConfigured, getPlan, stripe } from "@/lib/billing";

export async function POST(req: NextRequest) {
  if (!billingConfigured()) return Response.json({ error: "billing not configured" }, { status: 503 });
  const form = await req.formData().catch(() => null);
  const planId = String(form?.get("plan") ?? "");
  const email = String(form?.get("email") ?? "").trim();
  const orgName = String(form?.get("org_name") ?? "").trim();
  const plan = getPlan(planId);
  if (!plan || !email || !orgName) return Response.json({ error: "plan, email, org_name required" }, { status: 400 });

  const origin = req.nextUrl.origin;
  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    customer_email: email,
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "usd",
        recurring: { interval: "month" },
        unit_amount: plan.priceUsd * 100,
        product_data: { name: `SAT Question Engine — ${plan.name}`, description: plan.blurb },
      },
    }],
    metadata: { org_name: orgName, plan: plan.id, email },
    subscription_data: { metadata: { org_name: orgName, plan: plan.id } },
    success_url: `${origin}/signup/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/signup?cancelled=1`,
    allow_promotion_codes: true,
  });
  return Response.redirect(session.url!, 303);
}
