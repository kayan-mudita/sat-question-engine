// Post-checkout landing: verifies the session with Stripe server-side and shows the org's
// access code. Provisioning is idempotent with the webhook (first caller wins).
import { billingConfigured, provisionOrg, stripe } from "@/lib/billing";

export const metadata = { title: "Welcome — SAT Question Engine" };
export const dynamic = "force-dynamic";

export default async function SuccessPage({ searchParams }: { searchParams?: { session_id?: string } }) {
  const sid = searchParams?.session_id;
  if (!billingConfigured() || !sid) {
    return <Err msg="Missing checkout session. If you just paid, check your email or contact support." />;
  }
  let code: string | null = null;
  let orgName = "";
  try {
    const s = await stripe().checkout.sessions.retrieve(sid);
    if (s.payment_status === "paid" || s.status === "complete") {
      const rec = await provisionOrg({
        checkoutId: s.id,
        name: s.metadata?.org_name || "New Org",
        email: s.metadata?.email || s.customer_details?.email || "",
        plan: (s.metadata?.plan as "starter" | "pro" | "studio") || "starter",
        customer: typeof s.customer === "string" ? s.customer : s.customer?.id,
        subscription: typeof s.subscription === "string" ? s.subscription : s.subscription?.id,
      });
      code = rec.access_code;
      orgName = rec.name;
    }
  } catch {
    /* fall through to error below */
  }
  if (!code) return <Err msg="We couldn't confirm this payment. If you were charged, contact support with your receipt." />;

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="font-display text-3xl">You're in, {orgName}.</h1>
      <p className="mt-3 text-muted">This is your access code. It signs in everyone on your team — keep it somewhere safe.</p>
      <div className="mt-6 border-2 border-brass bg-panel px-6 py-5 text-center font-mono text-2xl tracking-wider">{code}</div>
      <form action="/api/auth/login" method="post" className="mt-6">
        <input type="hidden" name="code" value={code} />
        <button className="btn-primary w-full">Enter the engine</button>
      </form>
    </div>
  );
}

function Err({ msg }: { msg: string }) {
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="font-display text-3xl">Hmm.</h1>
      <p className="mt-3 border-l-4 border-accent bg-tone px-4 py-3">{msg}</p>
    </div>
  );
}
