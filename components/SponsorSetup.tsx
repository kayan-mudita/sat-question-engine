"use client";
import { useState } from "react";
import { ArrowRight, Copy, Check } from "lucide-react";
import { useResource, Waiting } from "./Workspace";
import { request,message,type Skill } from "@/lib/browser";
export function SponsorSetup({family}:{family:boolean}){
  const data=useResource<{catalog:Skill[];samples:Skill[]}>("/api/coach");
  const [step,go]=useState(0),[name,write]=useState(""),[practice,setName]=useState("");
  const [focus,teach]=useState("Both sections"),[date,setDate]=useState(""),[target,aim]=useState(""),[lessonDate,meet]=useState("");
  const [mode,choose]=useState(family?"none":"check"),[skill,pick]=useState(""),[samples,source]=useState(false);
  const [link,invite]=useState(""),[busy,wait]=useState(false),[error,fail]=useState(""),[copied,mark]=useState(false);
  if(!data.data)return <Waiting resource={data}/>;
  const demo=!!data.data.samples.length&&(samples||!data.data.catalog.length);
  const skills=(demo?data.data.samples:data.data.catalog).filter(s=>family||focus==="Both sections"||s.test===focus);
  const topic=skills.find(s=>s.id===skill)||skills[0];
  const path=family?"/family":"/tutor";
  async function save(){
    if(busy)return;
    if(step===0){go(1);window.scrollTo(0,0);return;}
    wait(true);fail("");
    try{
      const r=await request("/api/coach",{action:"add",name,mode,skill:topic?.id,tier:"Mixed",count:5,demo,
        setup:{practice,focus,date:date||undefined,target:target?Number(target):undefined,lessonDate:lessonDate||undefined}});
      invite(location.origin+"/join#"+r.code);go(2);window.scrollTo(0,0);
    }catch(e){fail(message(e));}finally{wait(false);}
  }
  return <form className="paper stack setup-flow" onSubmit={e=>{e.preventDefault();if(!link)void save();}}>
    <div className="between"><div className="eyebrow">{family?"Family setup":"Tutor setup"}</div><small>Step {step+1} of 3</small></div>
    <div className="step-line">{[0,1,2].map(i=><span key={i} className={i<=step?"lit":""}/>)}</div>
    {step===0?<><h1>{family?"Who’s getting ready for the SAT?":"Let’s set up your first lesson."}</h1>
      {family?<p>Your subscription covers one learner. They’ll use their own sign-in and can adjust their study goals.</p>:
        <><label>Practice or tutor name<input value={practice} onChange={e=>setName(e.target.value)} maxLength={80} required placeholder="e.g. Westside Tutoring"/></label>
          <label>What do you teach?<select value={focus} onChange={e=>teach(e.target.value)}>{["Both sections","Math","Reading and Writing"].map(s=><option key={s}>{s}</option>)}</select></label></>}
      <label>{family?"Child’s first name or nickname":"First student’s name"}<input value={name} maxLength={50} required placeholder="e.g. Maya" onChange={e=>write(e.target.value)}/></label>
      <div className="goal-fields"><label>SAT date · optional<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
        <label>Target score · optional<input placeholder="e.g. 1400" type="number" min={400} max={1600} step={10} value={target} onChange={e=>aim(e.target.value)}/></label></div>
      {!family&&<label>Next lesson · optional<input type="date" value={lessonDate} onChange={e=>meet(e.target.value)}/></label>}
      <button className="btn" disabled={!name.trim()||(!family&&!practice.trim())}>Next <ArrowRight/></button></>:
      step===1?<><h1>{family?"How would you like to help?":"Choose work for "+name}</h1>
        <p>{family?"You’ll see the scores and skills for work you assign. Their own tests and notes stay private.":"The assignment appears on their Today page. Results will help you choose a focus for your lesson."}</p>
        {[[family?"none":"check",family?"Let "+name+" choose":"Start with a quick check",family?"Leave the first practice decision to them.":"8 questions across both sections · about 12 min"],
          ["full","Full diagnostic","98 questions · 2 hr 24 min with a break"],["drill","Target one skill","5 mixed questions"],
          [family?"check":"none",family?"Short exercise":"Invite without assigning",family?"8 questions · about 12 min":"Plan the first assignment later."]].map(([k,h,p])=>
          <button className="choice" type="button" key={k} aria-pressed={mode===k} onClick={()=>choose(k)}><div><b>{h}</b><p>{p}</p></div>{mode===k&&<Check/>}</button>)}
        {mode!=="none"&&!!data.data.samples.length&&<label>Question source<select value={demo?"samples":"catalog"} onChange={e=>source(e.target.value==="samples")}>
          {!!data.data.catalog.length&&<option value="catalog">Vetted catalog</option>}<option value="samples">Local samples · uncalibrated</option></select></label>}
        {mode==="drill"&&<label>Topic<select value={topic?.id||""} onChange={e=>pick(e.target.value)}>{skills.map(s=><option key={s.id} value={s.id}>{s.subsection}</option>)}</select></label>}
        {mode==="drill"&&!topic&&<small>No matching skills yet. Choose another activity.</small>}
        <div className="between"><button type="button" disabled={busy} onClick={()=>go(0)}>Back</button><button className="btn" disabled={busy||(mode==="drill"&&!topic)}>{busy?"Preparing…":"Create invitation"} <ArrowRight/></button></div></>:
        <><h1>Give {name} their own sign-in.</h1>
          <p>{mode==="none"?"They can start with their own practice.":"Their first assignment is ready."} Share this private link directly. It works once, expires in seven days and opens the learner’s account.</p>
          <input readOnly aria-label="Private invitation" value={link} onFocus={e=>e.target.select()}/>
          <button type="button" className="btn" onClick={async()=>{try{await navigator.clipboard.writeText(link);mark(true);}catch{fail("Select and copy the link above.");}}}><Copy/>{copied?"Link copied":"Copy invitation"}</button>
          <small>No email was sent. They should open it on their own device. You can replace the link from the dashboard.</small>
          <a href={path} className="text-link">{family?"Open family dashboard":"Open tutor dashboard"} <ArrowRight/></a></>}
    {error&&<div role="alert" className="error">{error}</div>}
  </form>;
}
