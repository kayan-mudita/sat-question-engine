import { audience,planFor } from "@/lib/plans";
import { appOrigin } from "@/lib/customer";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { billingConfigured, getPlan, stripe } from "@/lib/billing";
import { changeCustomer, customer, digest, identity, membership, sameSite, type Order } from "@/lib/customer";

class Conflict extends Error {}
export async function POST(req: NextRequest) {
  const email = await identity();
  if (!email || !sameSite(req)) return Response.json({ error: "Please sign in again." }, { status: 401 });
  if (!billingConfigured()) return Response.json({ error: "Checkout is unavailable." }, { status: 503 });
  const body=await req.json().catch(()=>null);
  const plan=getPlan(body?.plan);
  const buyer=audience(body?.buyer);
  if(body?.buyer!==undefined&&plan&&!planFor(buyer,plan.id))return Response.json({error:"Choose a matching plan."},{status:400});
  if (!plan) return Response.json({ error: "Choose a plan." }, { status: 400 });
  const origin = appOrigin(req);
  try {
    const previous = await customer(email);
    const org = await membership(email);
    if (org && (org.active || org.subscription_status !== "canceled")) throw new Conflict("Manage your existing subscription in billing.");
    // Reuse one checkout per verified account, even across tabs or an interrupted request.
    const pending = previous?.order;
    let order: Order = pending ?? { buyer, id: randomUUID(), plan: plan.id, started: Date.now() };
    if (pending?.checkout) {
      const existing = await stripe().checkout.sessions.retrieve(pending.checkout);
      if (existing.status === "complete") return Response.json({ url: "/signup/success" });
      if (existing.status === "open") {
        if (pending.plan === plan.id && audience(pending.buyer)===buyer && existing.url) return Response.json({ url: existing.url });
        await stripe().checkout.sessions.expire(existing.id);
      }
      order = { buyer, id: randomUUID(), plan: plan.id, started: Date.now() };
    } else if (pending && pending.started < Date.now() - 86400000) {
      order = { buyer, id: randomUUID(), plan: plan.id, started: Date.now() };
    } else if (order.plan !== plan.id||audience(order.buyer)!==buyer) throw new Conflict("Finish opening your previous plan before changing plans.");
    await changeCustomer(email, current => {
      if (current.org !== previous?.org || current.completed !== previous?.completed || current.order?.id !== pending?.id || current.order?.checkout !== pending?.checkout)
        throw new Conflict("Checkout changed in another tab. Refresh to continue.");
      return { ...current, order };
    });
    const session = await stripe().checkout.sessions.create({
      mode: "subscription", customer_email: email,
      line_items: [{ quantity: 1, price_data: { currency: "usd", recurring: { interval: "month" },
        unit_amount: plan.priceUsd * 100, product_data: { name: "Setwise — " + plan.name, description: plan.blurb } } }],
      metadata: { account: digest(email), order: order.id, plan: plan.id },
      subscription_data: { metadata: { plan: plan.id } },
      success_url: origin + "/signup/success",
      cancel_url: origin + "/plans?cancelled=1&plan=" + plan.id+"&for="+buyer,
    }, { idempotencyKey: order.id });
    await changeCustomer(email, current => {
      if (current.order?.id !== order.id) throw new Conflict("Checkout changed. Refresh to continue.");
      return { ...current, order: { ...order, checkout: session.id } };
    });
    if (!session.url) throw new Error("Missing checkout");
    return Response.json({ url: session.url });
  } catch (e) {
    if (e instanceof Conflict) return Response.json({ error: e.message }, { status: 409 });
    console.error("Stripe checkout failed");
    return Response.json({ error: "We couldn’t open Stripe. Please retry." }, { status: 503 });
  }
}
