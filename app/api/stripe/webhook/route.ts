import { NextRequest } from "next/server";
import { changeCustomer, customer as findCustomer, digest, emailAddress } from "@/lib/customer";
import { updateJSON, store } from "@/lib/atomic-store";
import type { OrgRecord } from "@/lib/billing";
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
        const order = checkout.metadata?.order;
        if (order) {
          const email = emailAddress(checkout.customer_email);
          if (!email || digest(email) !== checkout.metadata?.account) throw new Error("Invalid customer");
          const account = await findCustomer(email);
          if (account?.completed !== checkout.id) {
            if (account?.order?.id !== order || account.order.checkout !== checkout.id || account.order.plan !== plan.id)
              throw new Error("Order mismatch");
            // A returning subscriber keeps the same library and attempt history.
            let org = account.org;
            if (org) {
              await updateJSON<OrgRecord>("orgs", "org/" + org, () => { throw new Error("Missing membership"); }, rec => {
                if (rec.email !== email || rec.stripe_subscription !== id && rec.subscription_status !== "canceled") throw new Error("Unexpected renewal");
                return { ...rec, stripe_customer: customer, stripe_subscription: id, plan: plan.id, active: true, subscription_status: current.status };
              });
              await store("orgs").setJSON("by-customer/" + customer, { org });
            } else {
              org = (await provisionOrg({ checkoutId: checkout.id, name: "My workspace", email, plan: plan.id, customer, subscription: id })).org;
            }
            await changeCustomer(email, prev => {
              if (prev.completed === checkout.id) return prev;
              if (prev.order?.checkout !== checkout.id) throw new Error("Order changed");
              return { org, buyer:prev.order.buyer, completed: checkout.id };
            });
          }
        } else if (checkout.metadata?.org_name && checkout.metadata.email) {
          await provisionOrg({ checkoutId: checkout.id, name: checkout.metadata.org_name,
            email: checkout.customer_details?.email || checkout.metadata.email, plan: plan.id, customer, subscription: id });
        }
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
