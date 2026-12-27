"use client";
import { OfficialScores } from "./OfficialScores";
import { useState } from "react";
import type { Progress } from "@/lib/learning";
import { Today,ReviewList } from "./StudyPlan";
import { TrainingPlan } from "./Training";
import { Basics } from "./Basics";
import { ListChecks,CalendarDays,GraduationCap } from "lucide-react";

import { ArrowRight, BookOpen, Calculator, ChevronRight, ClipboardList, FileChartColumn, House, Settings2, Timer } from "lucide-react";
import { Brand, SignOut } from "./Brand";
import { useResource, Waiting } from "./Workspace";
import { message, request, prettyDate,type Skill } from "@/lib/browser";
import type { Profile } from "@/lib/customer";
import type { summary } from "@/lib/exam";
import { tiers } from "@/lib/difficulty";
type Inventory=Skill & {count:number;counts:number[]};
type Data={assigned:{id:string;title:string;mode:string;count?:number;demo:boolean}[];local:Progress;published:Progress;catalog:Inventory[];samples:Inventory[];history:ReturnType<typeof summary>[]};
export function StudentHome({profile,email,billing,query}:{profile:Profile;email:string;billing:boolean;query:{tab?:string;skill?:string;billing?:string;demo?:string}}){
  const resource=useResource<Data>("/api/exams");
  const [tab,view]=useState(["drill","full","review","reports","account","basics","plan","scores"].includes(query.tab||"")?query.tab!:"home");
  const [source,switchSource]=useState(query.demo?"samples":"");
  const [skill,choose]=useState(query.skill||profile.skill);
  const [tier,rate]=useState("Mixed");
  const [count,number]=useState(5);
  const [error,fail]=useState("");
  type Launch={mode:string;title:string;skill?:string;count?:number;lesson?:string;tier?:string;demo:boolean};
  const [ready,confirm]=useState<Launch>();
  const [strict,lock]=useState(false);
  const [busy,wait]=useState(false);
  const data=resource.data;
  const demo=source==="samples"||(!source&&!data?.catalog.length&&!!data?.samples.length);
  const skills=(demo?data?.samples:data?.catalog)||[];
  const plan=demo?data?.local:data?.published;
  const chosen=skills.find(s=>s.id===skill)||skills[0];
  const available=chosen?(tier==="Mixed"?chosen.count:chosen.counts[tiers.findIndex(t=>t===tier)]):0;
  const size=Math.min(count,available);
  const stock=plan?.fresh[chosen?.id];
  const unseen=(tier==="Mixed"?stock?.count:stock?.tiers[tiers.findIndex(t=>t===tier)])||0;
  const resume=data?.history.find(s=>!s.complete);
  const history=data?.history.filter(s=>s.complete)||[];
  function open(next:string){
    fail("");view(next);window.history.replaceState(null,"","/learn?tab="+next+(demo?"&demo=1":""));window.scrollTo(0,0);
  }
  function start(mode=tab,skill=chosen?.id,n=size){
    fail("");lock(false);
    confirm({mode,title:mode==="full"?"Full-length SAT practice":mode==="check"?"Quick exercise":skills.find(s=>s.id===skill)?.subsection||"Topic drill",
      skill,count:n,tier:tab==="drill"?tier:"Mixed",demo});
  }
  async function begin(){
    if(!ready||busy)return;
    wait(true);fail("");
    try{
      const res=await request("/api/exams",{...ready,flexible:ready.mode==="full"&&!strict});
      location.assign("/test?id="+res.id);
    }catch(e){fail(message(e));wait(false);}
  }
  if(ready)return <div className="gate"><div className="wrap bar"><Brand home="/learn"/></div><main className="wrap gate-body"><div className="paper stack setup-flow">
    <div className="eyebrow"><Timer/>{ready.lesson?"Assignment":"Independent practice"}{ready.demo?" · Local samples":""}</div>
    <h1>Ready to begin?</h1><h3>{ready.title}</h3>
    {ready.mode==="full"?<><p>98 questions · 2 hr 24 min including a 10-minute break. Start with Reading and Writing. You’ll have a calculator for Math.</p>
      <label className="row timing-mode"><input type="checkbox" checked={strict} onChange={e=>lock(e.target.checked)}/>Use strict test-day timing</label>
      <p>{strict?"Every module and the break run their full length.":"Practice timing lets you submit a module early from Review and end the break when ready."} Once you move on, you can’t return to a previous module.</p></>:
      <p>{ready.mode==="check"?"8 questions · about 12 minutes across both subjects.":ready.count+" timed questions. Review before you submit."} You may finish early.</p>}
    {ready.lesson&&<small>Completion, score and skill summaries are shared with the person who assigned this work.</small>}
    <div className="note">The clock starts only when you press Begin. It keeps running if you leave the page.</div>
    {error&&<p role="alert" className="error">{error}</p>}
    <div className="between"><button disabled={busy} onClick={()=>{confirm(undefined);fail("");}}>Go back</button><button className="btn" disabled={busy} onClick={begin}>{busy?"Preparing…":"Begin"} <ArrowRight/></button></div>
  </div></main></div>;
  const cards=[["drill","Topic drills",BookOpen],["full","Practice tests",ClipboardList]] as const;
  const results=<section className="stack"><div className="between"><h3>{tab==="home"?"Recent reports":"Completed practice"}</h3>
    {tab==="home"&&history.length>3&&<button className="text-link" onClick={()=>open("reports")}>All reports <ArrowRight/></button>}</div>
    <div className="paper listing">{history.length?history.slice(0,tab==="home"?3:history.length).map(h=>
      <a className="entry" href={"/test?id="+h.id} key={h.id}><div>{h.title}<small>{prettyDate(new Date(h.created).toISOString())}{h.demo?" · Sample questions":""}</small></div><b>{h.correct} / {h.total}</b><ChevronRight/></a>):
      <div className="entry"><div><b>See what to practice next</b><p>Finish a drill or test to unlock your first report.</p></div><button className="text-link" onClick={()=>open("drill")}>Try a drill <ArrowRight/></button></div>}</div></section>;
  const training=(compact=false)=>plan&&<TrainingPlan key={String(demo)} {...{compact,plan,profile,skills,history,demo,open}} drill={(id,n)=>{choose(id);number(n);rate("Mixed");open("drill");}}/>;
  const baseline=!history.some(h=>h.demo===demo&&h.mode==="full");
  return <div className="workspace student">
    <aside className="rail"><Brand home="/learn"/>
      <nav>{([["home","Today",House],["plan","Training plan",CalendarDays],...cards,["review","Review",ListChecks],["reports","Setwise reports",FileChartColumn],["scores","Official scores",FileChartColumn],["basics","SAT basics",GraduationCap],["account","Account",Settings2]] as const).map(([key,label,Icon])=>
        <a key={key} aria-current={tab===key?"page":undefined} href={"/learn?tab="+key} onClick={e=>{e.preventDefault();open(key);}}><Icon/>{label}</a>)}</nav>
      <div className="rail-bottom row"><div className="avatar">{profile.name[0].toUpperCase()}</div><div className="truncate"><b>{profile.name}</b><SignOut/></div></div>
    </aside>
    <main className="desk stack spacious">
      {tab==="account"?<><h1>Account</h1><article className="paper stack"><h3>{profile.name}</h3><p>{email}</p>
        <a className="text-link" href="/onboarding">Edit study preferences</a>
        {billing&&<form method="post" action="/api/stripe/portal"><button className="btn outline">Manage subscription</button></form>}
        {query.billing&&<p className="error">Billing unavailable. Please retry.</p>}<SignOut/></article></>:
      tab==="scores"?<><h1>Score checkpoints</h1><OfficialScores/></>:
      tab==="basics"?<><h1>SAT basics</h1><section className="paper stack"><Basics/><div className="row"><button className="btn" onClick={()=>open("full")}>Explore a full test</button><button className="text-link" onClick={()=>open("drill")}>Choose a drill</button></div></section></>:
      !data?<Waiting resource={resource}/>:<>
          {!!data.samples.length&&<div className="row source-line"><div className="segments">{!!data.catalog.length&&<button aria-pressed={!demo} onClick={()=>{switchSource("catalog");fail("");}}>Vetted questions</button>}<button aria-pressed={demo} onClick={()=>{switchSource("samples");fail("");}}>Local samples</button></div>
            {demo&&<small>Original, uncalibrated preview questions.</small>}</div>}
        {tab==="plan"&&training()}
        {tab==="home"&&!!data.assigned.length&&!resume&&<section className="paper stack"><div className="eyebrow">Assigned to you</div>
          <small>Your tutor or parent sees the results of these assignments. You’ll confirm before the timer starts.</small>
          {data.assigned.map(a=><div className="entry" key={a.id}><div><b>{a.title}</b>
            <small>{a.mode==="full"?"98 questions · 144 minutes":a.mode==="check"?"8 questions · 12 minutes":a.count+" questions"}{a.demo?" · Local samples":""}</small></div>
            <button className="btn compact" disabled={busy} onClick={()=>{lock(false);confirm({title:a.title,mode:a.mode,count:a.count,demo:a.demo,lesson:a.id});}}>Start assignment</button></div>)}</section>}
        {tab==="home"&&(!data.assigned.length||resume)&&<Today {...{profile,skills,demo,resume,open,busy,error}} plan={plan!} training={training(true)} start={start}/>}
        {tab==="home"&&!!data.assigned.length&&!resume&&error&&<p role="alert">{error}</p>}
        {tab==="review"&&<ReviewList {...{profile,skills,demo}} plan={plan!}/>}
        {tab==="reports"&&<><div className="between"><h1>Setwise reports</h1><button className="text-link" onClick={()=>open("scores")}>Official score history →</button></div><p>These are Setwise practice results. Bluebook and official SAT scores have their own history.</p></>}
        {(tab==="reports"||tab==="home")&&!!data.history.filter(h=>!h.complete&&!(tab==="home"&&h===resume)).length&&<div className="paper listing">
          {data.history.filter(h=>!h.complete&&!(tab==="home"&&h===resume)).map(h=><a className="entry" key={h.id} href={"/test?id="+h.id}>{h.title}<b>Resume →</b></a>)}</div>}
        {(tab==="reports"||tab==="home")&&results}
        {(tab==="drill"||tab==="full")&&<>
          <header><div className="eyebrow">{tab==="full"?"Practice tests":"Topic drills"}</div><h1>{tab==="full"?(baseline?"Full-length diagnostic":"Simulate test day"):"Choose your focus"}</h1></header>
          {tab==="drill"?<div className="columns composer"><section className="paper stack"><h3>Topic</h3>
            {!skills.length&&<p>No questions have been published yet.</p>}
            {["Math","Reading and Writing"].map(t=><details key={t} open={chosen?.test===t}><summary>{t}</summary>
              {skills.filter(s=>s.test===t).map(s=><button key={s.id} className="topic" aria-pressed={s===chosen} onClick={()=>{choose(s.id);rate("Mixed");fail("");}}>
                {s.test==="Math"?<Calculator/>:<BookOpen/>}<span>{s.subsection}</span><small>{s.count}</small></button>)}</details>)}
          </section>
          <div className="paper summary stack"><h3>{chosen?.subsection}</h3>
            <label>Difficulty<select value={tier} onChange={e=>rate(e.target.value)}><option>Mixed</option>{tiers.map((t,i)=><option key={t} value={t}>{t} ({chosen?.counts[i]||0})</option>)}</select></label>
            <label>Questions<select value={size} onChange={e=>number(Number(e.target.value))}>{Array.from({length:Math.min(available,30)},(_,i)=><option key={i}>{i+1}</option>)}</select></label>
            <small><Timer/> {Math.ceil(size*(chosen?.test==="Math"?2100/22:1920/27)/60)} min at SAT pace · Submit anytime</small>
            <small>{unseen} unseen in this selection.{size>unseen?" Reduce the count to use fresh questions.":""}</small>
            <button className="btn" onClick={()=>start()} disabled={!size||busy||size>unseen}>{busy?"Preparing…":"Start drill"} <ArrowRight/></button>
            {error&&<p className="error" role="alert">{error}</p>}</div></div>:
          <div className="columns composer">
            <section className="paper stack"><h3>98 questions · 2 hr 24 min</h3>
              <div className="entry"><BookOpen/><div>Reading and Writing<small>2 × 32 minutes · 27 questions per module</small></div></div>
              <div className="entry"><Timer/><div>10-minute break<small>Math begins automatically after the break.</small></div></div>
              <div className="entry"><Calculator/><div>Math<small>2 × 35 minutes · 22 questions per module</small></div></div>
              <p>Module 1 determines the difficulty of Module 2 separately in each section. Each module includes two unscored questions. Review is available only within the current module.</p>
            </section>
            <div className="paper summary stack"><h3>{baseline?"Set your baseline":"Adaptive practice"}</h3>{baseline&&<p>Take a full practice test to find out which skills to work on. You can skip this and start with a topic drill.</p>}
              <p>Each section starts with a mix of difficulties. Your answers and the difficulty of those questions determine which second module you get.</p>
              <small>Our ability estimate is a practice approximation. Your report shows scored answers, skill breakdowns and the route you took.</small>
              {plan?.seen?<small>Only fresh questions are used. You’ll see a message if there aren’t enough for another full test.</small>:null}
              <b>Choose practice or strict timing on the next screen.</b>
              <button className="btn" disabled={busy} onClick={()=>start()}>{busy?"Preparing…":"Start full test"} <ArrowRight/></button>
              {error&&<p className="error" role="alert">{error}</p>}
            </div>
          </div>}
          {tab==="full"&&<div className="paper between"><div><h3>Short on time?</h3><p>Try eight questions in about 12 minutes, or pick one skill.</p></div>
            <div className="row"><button className="text-link" disabled={busy||!plan?.canCheck} onClick={()=>start("check")}>Start quick exercise</button>
            <button className="text-link" onClick={()=>open("drill")}>Choose a drill</button></div></div>}
        </>}
      </>}
    </main>
  </div>;
}
