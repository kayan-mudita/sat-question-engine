import { audience } from "@/lib/plans";
import { redirect } from "next/navigation";
import { billingConfigured } from "@/lib/billing";
import { identity, membership, customer } from "@/lib/customer";
import { getSession } from "@/lib/auth";
import { Gate } from "@/components/Brand";
import { ChoosePlan } from "@/components/Access";
export const metadata = { title: "Choose your plan" };
export default async function Plans({searchParams}:{searchParams:Promise<{plan?:string; for?:string; cancelled?:string; billing?:string}>}){
  if(await getSession()) redirect("/dashboard");
  const email = await identity();
  if(!email) redirect("/signup");
  const org = await membership(email);
  if(org?.active) redirect("/signup/success");
  const params = await searchParams;
  const pending = (await customer(email))?.order;
  return <Gate signed><div className="stack center paywall">
    <div className="eyebrow">Step 2 of 3 · Subscription</div>
    {params.billing && <div className="error">We couldn’t open the billing portal. Try again shortly.</div>}
    {org && org.subscription_status !== "canceled" ? <><h1>Resume your subscription</h1>
      <p>Check your payment method in Stripe to restore your access.</p>
      <form action="/api/stripe/portal" method="post"><button className="btn">Manage billing</button></form></> :
      <><h1>Choose your monthly plan</h1><p>All plans include drills, timed tests, and progress reports.</p>
      <small>Signed in as {email}</small>
      {params.cancelled && <div className="note">Checkout canceled. Pick a plan when you’re ready.</div>}
      {pending?.checkout && !params.cancelled && <a href="/signup/success" className="text-link">Already paid? Check payment status</a>}
      <ChoosePlan buyer={audience(params.for||pending?.buyer)} selected={params.plan || pending?.plan} configured={billingConfigured()}/></>}
    </div></Gate>;
}
