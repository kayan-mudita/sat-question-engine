import { NextRequest } from "next/server";
import type Stripe from "stripe";
import { provisionOrg, syncSubscription, subscriptionPlan, stripe, billingConfigured } from "@/lib/billing";

export async function POST(req: NextRequest) {
  if (!billingConfigured()) return new Response("billing not configured", { status: 503 });
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(await req.text(), req.headers.get("stripe-signature") ?? "", process.env.STRIPE_WEBHOOK_SECRET!);
  } catch { return new Response("bad signature", { status: 400 }); }
  try {
    if (["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(event.type)) {
      const checkout = event.data.object as Stripe.Checkout.Session;
      if (checkout.mode === "subscription" && checkout.payment_status === "paid" && checkout.status === "complete" && checkout.subscription) {
        const id = typeof checkout.subscription === "string" ? checkout.subscription : checkout.subscription.id;
        const current = await stripe().subscriptions.retrieve(id);
        const plan = subscriptionPlan(current);
        if (!plan || !["active", "trialing"].includes(current.status)) return Response.json({ received: true });
        const customer = typeof current.customer === "string" ? current.customer : current.customer.id;
        await provisionOrg({ checkoutId: checkout.id, name: checkout.metadata?.org_name || "New Org",
          email: checkout.customer_details?.email || checkout.metadata?.email || "", plan: plan.id, customer, subscription: id });
        await syncSubscription(current);
      }
    } else if (event.type.startsWith("customer.subscription.")) {
      const sub = event.data.object as Stripe.Subscription;
      // Fetch current state so delayed/out-of-order webhooks cannot restore stale access.
      await syncSubscription(await stripe().subscriptions.retrieve(sub.id));
    } else if (["invoice.payment_failed", "invoice.paid"].includes(event.type)) {
      const invoice = event.data.object as Stripe.Invoice;
      const subscription = invoice.parent?.subscription_details?.subscription;
      if (subscription) await syncSubscription(await stripe().subscriptions.retrieve(typeof subscription === "string" ? subscription : subscription.id));
    }
    return Response.json({ received: true });
  } catch {
    console.error("Billing webhook processing failed", { event_id: event.id, type: event.type });
    return new Response("billing update failed; retry required", { status: 500 });
  }
}
