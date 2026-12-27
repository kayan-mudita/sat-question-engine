import { PLANS, billingConfigured } from "@/lib/billing";

export const metadata = { title: "Sign up — SAT Question Engine" };

export default async function SignupPage({ searchParams }: { searchParams?: Promise<{ cancelled?: string }> }) {
  const configured = billingConfigured();
  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-10 border-b-2 border-brass/60 pb-6">
        <h1 className="font-display text-4xl">Put a question factory behind your tutoring.</h1>
        <p className="mt-3 max-w-2xl text-muted">
          Original, test-faithful SAT questions with rendered math and figures, answer-verified
          before you ever see them. Worksheets, quizzes, and analytics included on every plan.
        </p>
      </div>

      {(await searchParams)?.cancelled && (
        <p className="mb-6 border-l-4 border-accent bg-tone px-4 py-3 text-sm">Checkout cancelled. Pick a plan whenever you're ready.</p>
      )}
      {!configured && (
        <p className="mb-6 border-l-4 border-accent bg-tone px-4 py-3 text-sm">
          Self-serve billing isn't switched on for this deployment yet. If you have an access code, <a className="underline" href="/login">sign in here</a>.
        </p>
      )}

      <div className="grid gap-6 md:grid-cols-3">
        {PLANS.map((p) => (
          <form key={p.id} action="/api/stripe/checkout" method="post" className="flex flex-col border border-line bg-panel p-6">
            <input type="hidden" name="plan" value={p.id} />
            <div className="font-display text-xl">{p.name}</div>
            <div className="mt-2 font-display text-3xl">
              ${p.priceUsd}<span className="text-base text-muted">/mo</span>
            </div>
            <p className="mt-3 flex-1 text-sm text-muted">{p.blurb}</p>
            <div className="mt-5 space-y-3">
              <div>
                <label className="label" htmlFor={`org-${p.id}`}>Company or tutor name</label>
                <input id={`org-${p.id}`} name="org_name" required className="input" placeholder="Northside Prep Tutoring" />
              </div>
              <div>
                <label className="label" htmlFor={`email-${p.id}`}>Email</label>
                <input id={`email-${p.id}`} name="email" type="email" required className="input" placeholder="you@example.com" />
              </div>
              <button className="btn-primary w-full" disabled={!configured}>Start {p.name}</button>
            </div>
          </form>
        ))}
      </div>

      <p className="mt-8 text-sm text-muted">
        Every question is checked before it reaches you: deterministic math verifiers re-solve the
        computable items, and an independent judge answers every Reading &amp; Writing item blind
        before the key is accepted. Cancel anytime from your account page.
      </p>
    </div>
  );
}
