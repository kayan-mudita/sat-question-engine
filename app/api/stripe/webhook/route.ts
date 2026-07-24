// Stripe webhook: provisions the org on completed checkout; deactivates on subscription
// end. Provisioning is idempotent by checkout-session id (the success page also provisions,
// whichever lands first wins).
import { NextRequest } from "next/server";
import Stripe from "stripe";
import { provisionOrg, getOrgByCustomer, setOrgActive, stripe, billingConfigured } from "@/lib/billing";

export async function POST(req: NextRequest) {
  if (!billingConfigured()) return new Response("billing not configured", { status: 503 });
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const payload = await req.text();
  let event: Stripe.Event;
  try {
    event = secret
      ? stripe().webhooks.constructEvent(payload, req.headers.get("stripe-signature") ?? "", secret)
      : (JSON.parse(payload) as Stripe.Event); // unsigned only when no secret is set (local testing)
  } catch {
    return new Response("bad signature", { status: 400 });
  }

  if (event.type === "checkout.session.completed") {
    const s = event.data.object as Stripe.Checkout.Session;
    if (s.payment_status === "paid" || s.status === "complete") {
      await provisionOrg({
        checkoutId: s.id,
        name: s.metadata?.org_name || "New Org",
        email: s.metadata?.email || s.customer_details?.email || "",
        plan: (s.metadata?.plan as "starter" | "pro" | "studio") || "starter",
        customer: typeof s.customer === "string" ? s.customer : s.customer?.id,
        subscription: typeof s.subscription === "string" ? s.subscription : s.subscription?.id,
      });
    }
  } else if (event.type === "customer.subscription.deleted") {
    const sub = event.data.object as Stripe.Subscription;
    const customer = typeof sub.customer === "string" ? sub.customer : sub.customer?.id;
    if (customer) {
      const org = await getOrgByCustomer(customer);
      if (org) await setOrgActive(org.org, false);
    }
  }
  return Response.json({ received: true });
}
