"use client";
import { useState } from "react";
import { ArrowRight, Link2, Printer } from "lucide-react";
import { SkillSelect } from "./Workspace";
import { defaultSkill, message, request, type Skill } from "@/lib/browser";
import type { Profile } from "@/lib/customer";
export function Setup({initial,skills}:{initial:Profile|null;skills:Skill[]}){
  const [name,setName]=useState(initial?.name || "");
  const [skill,pick]=useState(initial?.skill || defaultSkill);
  const [delivery,choose]=useState(initial?.delivery || "quiz");
  const [error,fail]=useState("");
  const [busy,setBusy]=useState(false);
  const test=skills.find(s=>s.id===skill)?.test;
  async function save(){
    setBusy(true);
    try {await request("/api/profile",{name,skill,delivery},"PUT");location.assign("/dashboard");}
    catch(e){fail(message(e));setBusy(false);}
  }
  return <form className="paper narrow stack" onSubmit={e=>{e.preventDefault();void save();}}>
    <div className="eyebrow">{initial ? "Preferences" : "Step 3 of 3 · Workspace"}</div>
    <h1>What are you teaching next?</h1>
    <p>We’ll suggest a starter set based on your answers. Change these anytime in Account.</p>
    <label>First name<input placeholder="Your name" autoComplete="given-name" maxLength={60} required value={name} onChange={e=>setName(e.target.value)}/></label>
    <div className="segments">{["Math","Reading and Writing"].map(t=><button type="button" key={t} aria-pressed={test===t} onClick={()=>pick(skills.find(s=>s.test===t)!.id)}>{t.replace("and","&")}</button>)}</div>
    <label>Focus skill<SkillSelect skills={skills.filter(s=>s.test===test)} selected={skill} onChange={pick}/></label>
    <div><b>Preferred format</b><div className="segments"><button type="button" aria-pressed={delivery==="quiz"} onClick={()=>choose("quiz")}><Link2/>Online quiz</button><button type="button" aria-pressed={delivery==="print"} onClick={()=>choose("print")}><Printer/>Worksheet</button></div></div>
    {error && <div className="error" role="alert">{error}</div>}
    <button className="btn" disabled={busy}>{busy?"Saving…":"Open my workspace"} <ArrowRight/></button>
  </form>;
}
