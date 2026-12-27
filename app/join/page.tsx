"use client";
import { useState,useEffect } from "react";
import { Gate } from "@/components/Brand";
import { message,request } from "@/lib/browser";
export default function Join(){
  const [code,fill]=useState(""),[error,fail]=useState(""),[busy,wait]=useState(false);
  useEffect(()=>{fill(location.hash.slice(1));history.replaceState(null,"","/join");},[]);
  return <Gate><form className="narrow paper stack" onSubmit={async e=>{
    e.preventDefault();wait(true);
    try{await request("/api/join",{code:code.trim(),accept:true});location.replace("/learn");}
    catch(e){fail(message(e));wait(false);}
  }}><div className="eyebrow">Student invitation</div><h1>Your practice is covered.</h1>
    <p>Your tutor or parent pays for access. They’ll see completion, scores and skill summaries for work they assign. Your notes and personal practice stay private.</p>
    <label>One-time invitation code<input required type="password" value={code} onChange={e=>fill(e.target.value)}/></label>
    <small>Joining switches this browser to the learner account. Use your own device. If you sign out, ask for a new invitation.</small>
    {error&&<p role="alert">{error}</p>}<button className="btn" disabled={busy}>Accept and start</button></form></Gate>;
}
