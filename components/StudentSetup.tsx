"use client";
import { useState } from "react";
import { ArrowRight, Target, Timer, Compass, Check } from "lucide-react";
import { SkillSelect } from "./Workspace";
import { defaultSkill, request, message, type Skill } from "@/lib/browser";
import { calendarDay } from "@/lib/training";
import type { Profile } from "@/lib/customer";
import { Basics } from "./Basics";
import { Availability,defaultDays } from "./Training";

export function StudentSetup({initial,skills,sponsored}:{initial:Profile|null;skills:Skill[];sponsored:boolean}){
  const today=calendarDay(Date.now());
  const [name,setName]=useState(initial?.name||"");
  const [prep,experience]=useState(initial?.prep);
  const [refresher,guide]=useState(initial?.refresher);
  const [goal,setGoal]=useState(initial?.goal||"full");
  const [skill,pick]=useState(initial?.skill||defaultSkill);
  const [target,aim]=useState(String(initial?.target||""));
  const [testDate,schedule]=useState(initial?.testDate||"");
  const [minutes,budget]=useState(initial?.minutes||15);
  const [enabled,enable]=useState(!!initial?.training);
  const [value,change]=useState(initial?.training||defaultDays(today));
  const [busy,wait]=useState(false),[error,fail]=useState("");
  const [step,go]=useState(0);
  const end=refresher?3:2;
  const valid=!enabled||(testDate>today&&value.days.length>0);
  async function save(){
    if(busy||!valid)return;
    wait(true);
    try{
      await request("/api/profile",{name,skill,goal,delivery:"quiz",target:target?Number(target):undefined,
        testDate:testDate||undefined,minutes,prep,refresher,training:enabled?{...value,since:today}:undefined},"PUT");
      location.assign("/learn");
    }catch(e){fail(message(e));wait(false);}
  }
  const experienced=prep==="started";
  const choices=[
    ["full",Timer,experienced?"Take another full test":"Full-length diagnostic",experienced?"Refresh your baseline or rehearse under timed conditions.":"Recommended first · See your starting point across both sections."],
    ["drill",Target,"Focus on a topic","Choose a skill and go straight to a shorter timed exercise."],
    ["check",Compass,"Try a quick exercise","8 questions across both sections · About 12 minutes."] ] as const;
  return <form className="paper stack setup-flow" onSubmit={e=>{e.preventDefault();if(step<end){go(step+1);window.scrollTo(0,0);}else void save();}}>
    <div className="between"><div className="eyebrow">{initial?.goal?"Study preferences":sponsored?"Invited learner":"Student setup"}</div><small>{["Your goals","Your experience",refresher?"SAT basics":"First activity","First activity"][step]}</small></div>
    <div className="step-line">{Array.from({length:end+1},(_,i)=><span key={i} className={i<=step?"lit":""}/>)}</div>
    {!step?<><h1>When is your SAT?</h1>
      <p>If you haven’t picked a date, leave it open. You can change your goals anytime.</p>
      <label>First name<input required maxLength={60} value={name} onChange={e=>setName(e.target.value)} placeholder="Your first name"/></label>
      <div className="goal-fields"><label>Test date · optional<input type="date" value={testDate} onChange={e=>schedule(e.target.value)}/></label>
        <label>Target score · optional<input type="number" min={400} max={1600} step={10} placeholder="e.g. 1400" value={target} onChange={e=>aim(e.target.value)}/></label></div>
      <label>Time for a typical drill<select value={minutes} onChange={e=>budget(Number(e.target.value))}>
        {[10,15,20,30].map(m=><option value={m} key={m}>{m} minutes</option>)}</select></label>
      <small>Your target is a personal goal and never affects scoring.</small></>:
      step===1?<><h1>Have you started SAT prep?</h1>
        {(["new","started"] as const).map(t=><button className="choice" type="button" key={t} aria-pressed={prep===t}
          onClick={()=>{experience(t);guide(t==="new");}}>{t==="new"?"I’m just getting started":"I’ve already been practicing"}</button>)}
        <h3>Would you like a quick tour of the SAT?</h3>
        <p>See how the sections, timing and scores work. You can always find this under SAT basics.</p>
        <div className="row">{[true,false].map(b=><button type="button" className="choice" key={String(b)} aria-pressed={refresher===b} onClick={()=>guide(b)}>{b?"Show me the basics":"Skip the tour"}</button>)}</div></>:
      step<end?<><h1>The SAT in brief</h1><Basics/></>:
      <><h1>{experienced?"What would you like to practice?":"Choose your first activity"}</h1>
        {sponsored&&<div className="note">Assigned work appears first. These choices are for your own practice.</div>}
        {choices.map(([key,Icon,title,copy])=>
          <button type="button" key={key} className="choice" aria-pressed={goal===key} onClick={()=>setGoal(key)}><Icon/><div><b>{title}</b><p>{copy}</p>{key==="full"&&<small>98 questions · 2 hr 24 min including a break</small>}</div>{goal===key&&<Check/>}</button>)}
        {goal==="drill"&&<label>Preferred drill topic<SkillSelect skills={skills} selected={skill} onChange={pick}/></label>}
        <div className="plan-prompt stack"><label className="row"><input type="checkbox" checked={enabled} onChange={e=>enable(e.target.checked)}/>Build an optional training plan</label>
        {enabled?<><label>Test date<input type="date" value={testDate} onChange={e=>schedule(e.target.value)}/></label>
          <Availability {...{value,change}}/>{!valid&&<small>Select a future date and at least one short practice day.</small>}</>:<small>Study at your own pace or add a weekly schedule later.</small>}</div>
        <small>Save your choices to open Today. No timer starts during setup.</small></>}
    {error&&<div className="error" role="alert">{error}</div>}
    <div className="between">{step>0?<button type="button" disabled={busy} onClick={()=>{go(step-1);window.scrollTo(0,0);}}>Back</button>:<span/>}
      <button className="btn" type="submit" disabled={busy||!name.trim()||(step===1&&(!prep||refresher===undefined))||(step===end&&!valid)}>{step===end?"Go to my practice":"Next"} <ArrowRight/></button></div>
  </form>;
}
