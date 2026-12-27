"use client";
import { useEffect, useState } from "react";
import { ArrowRight, Check, KeyRound, LockKeyhole, Mail } from "lucide-react";
import { message, request } from "@/lib/browser";
import { PLANS, getPlan,planFor,offer,type Buyer } from "@/lib/plans";
import { Gate } from "./Brand";

export function Access({ signup, plan, invalid,buyer="student" }: { buyer?:Buyer;signup?: boolean; plan?: string; invalid?: boolean }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [legacy, setLegacy] = useState(invalid);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(invalid ? "That access code is invalid or inactive." : "");
  async function submit(resend = false) {
    setBusy(true); setError("");
    try {
      const result = await request("/api/auth/email", { email, code: sent && !resend ? code : undefined });
      if (result.sent) { setSent(true); setCode(""); }
      else location.assign("/plans"+(signup?"?for="+buyer+(getPlan(plan||"")?"&plan="+plan:""):""));
    } catch(e) { setError(message(e)); }
    finally { setBusy(false); }
  }
  return <Gate><div className="access">
    <div className="welcome"><img src="/art/stride.svg" alt=""/><h2>{buyer==="tutor"?"Plan your next lesson.":buyer==="parent"?"Support their practice.":"One skill at a time."}</h2><p>{buyer==="tutor"?"Your students get their own sign-in and you see their assigned results.":buyer==="parent"?"You manage billing. Your child gets a separate practice space.":"Practice at your own pace or take a timed test."}</p></div>
    <div className="stack">
      <div className="eyebrow">{legacy ? <KeyRound/> : <Mail/>}{signup ? "Step 1 of 3 · Account" : "Sign in"}</div>
      <h1>{legacy ? "Use an access code" : sent ? "Check your email" : signup ? "Create your account" : "Welcome back"}</h1>
      {legacy ? <form className="stack" action="/api/auth/login" method="post"><label>Access code<input name="code" type="password" required maxLength={256} autoComplete="current-password"/></label><button className="btn">Sign in <ArrowRight/></button></form> :
      <form className="stack" onSubmit={e => { e.preventDefault(); void submit(); }}>
        {sent ? <><p>Enter the six-digit code we sent to <strong>{email}</strong>. It expires in 10 minutes.</p>
          <label>Sign-in code<input autoFocus required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value)}/></label></> :
          <><p>{signup ? "Verify your email, then choose a monthly plan. You’ll review the price before paying." : "We’ll send a one-time sign-in code to your email."}</p>
          <label>Email address<input required type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)}/></label></>}
        <button disabled={busy} className="btn">{busy ? "Please wait…" : sent ? "Verify and continue" : "Email me a code"} <ArrowRight/></button>
        {sent && <div className="row"><button disabled={busy} type="button" className="text-link" onClick={() => submit(true)}>Resend code</button><button type="button" onClick={() => {setSent(false);setError("");setCode("");}}>Change email</button></div>}
      </form>}
      {error && <div className="error" role="alert">{error}</div>}
      {!sent && <small>{signup ? "Already have an account? " : "New to Setwise? "}<a className="text-link" href={signup ? "/login" : "/signup"}>{signup ? "Sign in" : "Create account"}</a></small>}
      {!signup&&<a className="text-link" href="/join">Join with a student invitation</a>}
      {!signup && <button className="plain small" onClick={()=>{setLegacy(!legacy);setError("");setSent(false);}}>{legacy ? "Sign in with email" : "Have an access code?"}</button>}
    </div></div></Gate>;
}

export function ChoosePlan({ selected, configured,buyer:initial }: { buyer:Buyer;selected?: string; configured: boolean }) {
  const [buyer,role]=useState(initial);
  const [plan, choose] = useState(PLANS.find(p=>p.id===selected&&planFor(initial,p.id))??PLANS.find(p=>planFor(initial,p.id))!);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  async function checkout() {
    setBusy(true);setError("");
    try { location.assign((await request("/api/stripe/checkout",{plan:plan.id,buyer})).url); }
    catch(e) {setError(message(e));setBusy(false);}
  }
  return <><div className="segments buyer-select">{(["tutor","parent","student"] as const).map(v=><button key={v} aria-pressed={buyer===v} onClick={()=>{role(v);choose(PLANS.find(p=>planFor(v,p.id))!);setError("");}}>{v==="parent"?"Parent":v==="tutor"?"Tutor":"Student"}</button>)}</div>
    <div className="plans buyer-plans">{PLANS.filter(p=>planFor(buyer,p.id)).map(p => <button disabled={busy} key={p.id} aria-pressed={plan.id===p.id} className="paper stack plan" onClick={()=>choose(p)}>
    <span className="row"><strong>{p.name}</strong>{plan.id===p.id && <Check/>}</span>
    <span><b className="price">${p.priceUsd}</b> / month</span><span>{offer(buyer,p.id)}</span><small>{buyer==="student"?"A guided plan and timed practice.":"Separate sign-ins and reports for assigned work."}</small>
    </button>)}</div>
    {configured ? <><p>Pay ${plan.priceUsd} today. Renews monthly until canceled. Manage billing in Account.</p>
      <button className="btn" onClick={checkout} disabled={busy}><LockKeyhole/>{busy ? "Opening Stripe…" : "Continue to Stripe"}</button></> :
      <div className="note">Checkout is temporarily unavailable. You haven’t been charged.</div>}
    {error && <div className="error" role="alert">{error}</div>}</>;
}

export function Continue() {
  const [error,setError] = useState("");
  useEffect(()=>{
    let cancelled = false, timer: ReturnType<typeof setTimeout>, attempts=0;
    async function check(){
      try {
        const result = await request("/api/auth/continue",{});
        if(cancelled) return;
        if(result.next) return location.replace("/dashboard");
        if(++attempts < 15) {timer=setTimeout(check,2200);return;}
        setError("Your subscription isn’t active yet. If you just paid, check again shortly. You don’t need to pay again.");
      } catch(e){ if(!cancelled) setError(message(e)); }
    }
    void check();
    return ()=>{cancelled=true;clearTimeout(timer);};
  },[]);
  return <div className="paper narrow stack center"><h1>Setting up your workspace</h1>
    {error ? <><p role="alert">{error}</p><button className="btn" onClick={()=>location.reload()}>Check again</button><a href="/login">Sign in again</a></> :
      <p role="status">Confirming your subscription with Stripe…</p>}</div>;
}
