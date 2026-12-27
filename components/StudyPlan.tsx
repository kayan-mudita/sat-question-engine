"use client";
import { ArrowRight, CalendarDays, Check, ChevronRight, Clock3, Flag, Target } from "lucide-react";
import type { Profile } from "@/lib/customer";
import type { Progress } from "@/lib/learning";
import type { Skill } from "@/lib/browser";
import type { summary } from "@/lib/exam";
import { calendarDay } from "@/lib/training";
import { reasons } from "@/lib/reflection";

type PlanProps={plan:Progress;profile:Profile;skills:Skill[];demo:boolean};
type History=ReturnType<typeof summary>;
const toDrill=(id:string,demo:boolean)=>"/learn?tab=drill&skill="+encodeURIComponent(id)+(demo?"&demo=1":"");
const date=(at:number)=>new Date(at).toLocaleDateString("en-US",{month:"short",day:"numeric"});
const dayMs=86400000;
function StudyTrail({count}:{count:number}){
  return <svg viewBox="0 0 320 200" className="study-trail" aria-hidden="true">
    <path d="M12 161H157C221 161 145 104 213 104H245Q287 104 287 64Q287 30 245 30H144" stroke="#c8d6ff" strokeWidth="3" strokeDasharray="6 7" fill="none"/>
    {[[32,161],[91,161],[152,161],[181,121],[230,104],[287,66],[241,30],[184,30]].map(([x,y],i)=>
      <g key={x+','+y}><circle cx={x} cy={y} r="12" fill={i<count?"#a6efce":"#3457dd"} stroke="#fff" strokeWidth="2.5"/>
      {i<count?<path d={'M'+(x-5)+' '+y+'l4 4 7-8'} stroke="#182d62" strokeWidth="2.6" fill="none"/>:<circle cx={x} cy={y} r="3" fill="#fff"/>}</g>)}
    <g transform="translate(115 32) rotate(-10)"><path d="M0 -31L10 -11L32 -9L16 6L21 28L0 17L-21 28L-16 6L-32 -9L-10 -11Z" fill="#ffda68" stroke="#152347" strokeWidth="3" strokeLinejoin="round"/>
      <path d="M-7 -5v4M7 -5v4M-5 5q5 6 10 0" fill="none" stroke="#152347" strokeWidth="3" strokeLinecap="round"/></g>
    <path d="M48 64v24M36 76h24M264 142v20M254 152h20" stroke="#fff" strokeWidth="3" strokeLinecap="round"/>
  </svg>;
}
function Evidence({plan}:Pick<PlanProps,"plan">){
  return <div className="evidence">
    <div><Target/><strong>{plan.total?plan.right+" / "+plan.total:"—"}</strong><small>Correct on first sight</small></div>
    <div><Clock3/><strong>{plan.due}</strong><small>Skills due for review</small></div>
    <div><Check/><strong>{plan.checked}</strong><small>Passed a delayed check</small></div>
  </div>;
}
export function ReviewList({plan,skills,demo,compact=false}:PlanProps&{compact?:boolean}){
  const labels=new Map(skills.map(s=>[s.id,s.subsection]));
  const rows=plan.rows.slice(0,compact?3:undefined);
  return <section className="stack">
    {!compact&&<><header><div className="eyebrow">Your learning history</div><h1>Review</h1></header>
      <p>A missed skill returns after a day. A correct answer on a new question when it’s due moves the next check further out. Repeats still count in your reports.</p>
      <Evidence plan={plan}/></>}
    <div className="between"><h3>{compact?"Your review list":"Skills you’ve practiced"}</h3>
      {compact&&<a className="text-link" href={"/learn?tab=review"+(demo?"&demo=1":"")}>All skills <ArrowRight/></a>}</div>
    {rows.length?<div className="paper listing">{rows.map(r=>{
      const available=plan.fresh[r.skill]?.count||0;
      const due=r.due<=plan.now;
      return <div key={r.skill} className="entry study-item"><div>
        <b>{labels.get(r.skill)||r.skill}</b>
        <small>{r.total?r.right+"/"+r.total+" first attempts correct":"No new scored items"} · {available} unseen</small>
        {!compact&&<><small>{r.reason?reasons[r.reason][0]:r.missed?"Check your last miss":r.delayed?"Passed a delayed check":"First check pending"}</small>
        {r.reason&&<p>{reasons[r.reason][1]}</p>}
        <a className="text-link small" href={"/test?id="+r.report}>View report</a></>}
        </div><span className={due?"when due":"when"}>{due?"Due now":"Due "+date(r.due)}</span>
        {labels.has(r.skill)?<a className="text-link small" href={toDrill(r.skill,demo)}>{available?"Practice":"Repeat"} <ChevronRight/></a>:<small>Unavailable</small>}
      </div>;
    })}</div>:<div className="paper stack"><h3>Start with a few questions</h3><p>Your practice history will show up here after you finish. We’ll tell you when to revisit each skill.</p>
      <div><a href="/learn" className="btn compact">Go to Today <ArrowRight/></a></div></div>}
    {!compact&&<small>Counts use distinct question IDs. A different question may still use a familiar template. These checks show practice history, not an SAT score.</small>}
  </section>;
}
export function Today({plan,skills,profile,demo,resume,start,open,busy,error,training}:PlanProps&{
  training:React.ReactNode;
  resume?:History;start:(mode:"check"|"drill",skill?:string,n?:number)=>void; open:(tab:string)=>void;busy:boolean;error:string;
}){
  const first=!plan.completed;
  const full=first&&profile.goal==="full";
  const check=first&&profile.goal==="check"&&plan.canCheck;
  const id=first&&profile.goal==="drill"?profile.skill:plan.pick;
  const topic=skills.find(s=>s.id===id)||skills.find(s=>s.id===plan.pick)||skills[0];
  const row=plan.rows.find(r=>r.skill===topic?.id);
  const seconds=topic?.test==="Math"?2100/22:1920/27;
  const n=Math.min(plan.fresh[topic?.id]?.count||0,Math.floor((profile.minutes||15)*60/seconds));
  const days=profile.testDate?(Date.parse(profile.testDate)-Date.parse(calendarDay(plan.now)))/dayMs:null;
  const scheduled=!resume&&!!profile.training&&days!==null&&days>0&&(!first||days<=2);
  const title=resume?.title||(full?(profile.prep==="started"?"Take a full practice test":"Full-length diagnostic"):check?"Quick exercise":
    !topic?"Your catalog is empty":!n?"You’ve tried every question":topic.subsection);
  const desc=resume?"Your timer is still running. Pick up where you left off.":full?"Four timed modules with a ten-minute break. Choose a quiet time before you start.":
    check?"Try one question from each of eight SAT domains. Your answers will help us choose your first drill.":
    !topic?"No questions have been published yet.":!n?"Review past solutions or try another available topic.":
    first?(profile.goal==="check"?"Your catalog doesn’t cover all eight domains yet. Start with an available topic.":"Build a baseline in your focus topic. We’ll use your answers to plan a follow-up."):
    plan.kind==="due"?(row?.missed?"You missed this skill last time. See how it goes on a different question.":"It’s time to see what stuck. Try this skill again without looking at your notes."):
    plan.kind==="repair"?"This came up in your starting check. Work through a few more examples before tomorrow’s review.":
    plan.kind==="explore"?"You haven’t tried this topic yet. Let’s find out how it feels.":"Here’s another skill to practice while you wait for your next review.";
  const label=resume?"Resume":full?"Set up full test":check?"Start check":!n?"Choose a topic":"Start drill";
  return <>
    <header className="between"><div><div className="eyebrow">{new Date(plan.now).toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric"})}</div>
      <h1>Welcome, {profile.name}</h1></div><a className="goal-badge" href="/onboarding"><CalendarDays/>
      {days===null?"Set a test date":days<0?"Update test date":days===0?"Test day":days+" days to go"}
      {profile.target?" · Goal "+profile.target:""}</a></header>
    {scheduled?training:<section className="today-card"><div className="stack">
      <div className="eyebrow">{resume?"In progress":first?"Your first session":plan.kind==="due"?"Due for review":"Today’s practice"}</div>
      <h2>{title}</h2><p>{desc}</p>
      {row?.reason&&!resume&&!first&&<p>{reasons[row.reason][1]}</p>}
      <div className="row"><button className="btn" disabled={busy||(!topic&&!resume)} onClick={()=>{
        if(resume)location.assign("/test?id="+resume.id);
        else if(full)open("full");
        else if(check)start("check");
        else if(n)start("drill",topic.id,n);
        else open("drill");
      }}>{busy?"Preparing…":label} <ArrowRight/></button>
      {!resume&&(check||full||n>0)&&<span>{check?"8 questions · 12 min":full?"98 questions · 2 hr 24 min":n+" questions · "+Math.ceil(n*seconds/60)+" min"}</span>}</div>
      {!resume&&((check&&plan.seen>0)||(!full&&(check||n>0)))&&<small>You’ll confirm before the timer starts.</small>}
      </div><StudyTrail count={Math.min(plan.checked,8)}/></section>}
    {!scheduled&&!resume&&(first&&profile.training&&days!==null&&days>0?
      <button className="text-link" onClick={()=>open("plan")}>View training plan <ArrowRight/></button>:training)}
    {error&&<p role="alert" className="error">{error}</p>}
    {days!==null&&days>=0&&days<=14&&<div className="paper stack"><h3><Flag/> Test day is close</h3>
      <p>Check your admission details and device. Review recurring mistakes and use an official practice test for a score checkpoint.</p>
      <button className="text-link" onClick={()=>open("basics")}>SAT basics and resources</button></div>}
    {!first?<><Evidence plan={plan}/><ReviewList {...{plan,skills,profile,demo}} compact/></>:
      <section className="stack"><h3>How practice works</h3>
        <div className="study-steps">{[["01","Practice","Answer timed questions at SAT pace."],["02","Review","See each solution and note what tripped you up."],["03","Check again","Return after a delay to try another question."]].map(([num,title,copy])=>
          <article key={num}><b>{num}</b><div><h3>{title}</h3><p>{copy}</p></div></article>)}</div></section>}
  </>;
}
