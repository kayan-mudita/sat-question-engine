// Post-checkout landing: verifies the session with Stripe server-side and reads the provisioned org's
// access code. Only the signed webhook provisions accounts; GET has no writes.
import { billingConfigured, getOrgByCheckout, stripe } from "@/lib/billing";

export const metadata = { title: "Welcome — SAT Question Engine" };
export const dynamic = "force-dynamic";

export default async function SuccessPage({ searchParams }: { searchParams?: Promise<{ session_id?: string }> }) {
  const sid = (await searchParams)?.session_id;
  if (!billingConfigured() || !sid) {
    return <Err msg="Missing checkout session. If you just paid, contact support with your receipt." />;
  }
  let code: string | null = null;
  let orgName = "";
  try {
    const s = await stripe().checkout.sessions.retrieve(sid);
    if (s.mode === "subscription" && s.payment_status === "paid" && s.status === "complete") {
      const rec = await getOrgByCheckout(s.id);
      if (!rec) return <Err msg="Payment received. Your account is being prepared; refresh this page in a moment." />;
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
