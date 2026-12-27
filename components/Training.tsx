"use client";
import { useState } from "react";
import { CalendarDays, ArrowRight } from "lucide-react";
import { calendarDay, schedule, weekdays, type Training } from "@/lib/training";
import type { Profile } from "@/lib/customer";
import type { Progress } from "@/lib/learning";
import type { summary } from "@/lib/exam";
import { message, request, type Skill } from "@/lib/browser";

export function Availability({value,change}:{value:Training;change:(t:Training)=>void}){
  return <div className="stack availability">
    <b>Short practice days</b>
    <div className="weekdays">{weekdays.map((name,i)=><button type="button" key={i} aria-pressed={value.days.includes(i)}
      onClick={()=>change({...value,days:value.days.includes(i)?value.days.filter(n=>i!==n):[...value.days,i]})}>{name}</button>)}</div>
    <label>Occasional full tests · 2 hr 24 min<select value={value.longDay??""} onChange={e=>change({...value,longDay:e.target.value===""?null:Number(e.target.value)})}>
      <option value="">I’ll choose when to take tests</option>{weekdays.map((name,i)=><option value={i} key={i}>{name}</option>)}</select></label>
    {value.longDay!==null&&<small>We suggest a test every four weeks at first, then every two weeks inside six weeks and weekly in the final fortnight. The last two days stay light.</small>}
  </div>;
}
export const defaultDays=(today:string):Training=>({days:[2,4,6],longDay:null,since:today});
type Props={profile:Profile; plan:Progress; skills:Skill[];history:ReturnType<typeof summary>[];demo:boolean;compact?:boolean;open:(s:string)=>void;drill:(id:string,n:number)=>void};
export function TrainingPlan({profile,plan,history,skills,demo,compact,open,drill}:Props){
  const today=calendarDay(plan.now);
  const [edit,editing]=useState(!profile.training||!profile.testDate||profile.testDate<=today);
  const [date,pick]=useState(profile.testDate||"");
  const [value,change]=useState(profile.training||defaultDays(today));
  const [minutes,budget]=useState(profile.minutes||15);
  const [busy,wait]=useState(false),[error,fail]=useState("");
  const [limit,more]=useState(8);
  const sessions=schedule(profile,plan,history.filter(h=>h.demo===demo),today,skills);
  const left=(Date.parse(profile.testDate||"")-Date.parse(today))/86400000;
  async function save(off=false){
    wait(true);fail("");
    try{
      await request("/api/profile",{...profile,minutes:off?profile.minutes:minutes,testDate:off?profile.testDate:date,training:off?undefined:{...value,since:today}},"PUT");
      location.assign("/learn?tab=plan"+(demo?"&demo=1":""));
    }catch(e){fail(message(e));wait(false);}
  }
  if(compact&&(!profile.training||left<=0))return <div className="paper between"><div><h3>{profile.training?"Update your test date":"Want a training plan?"}</h3>
    <p>Fit practice around your week. You can keep studying on your own.</p></div><button className="text-link" onClick={()=>open("plan")}>Training plan <ArrowRight/></button></div>;
  if(edit&&!compact)return <section className="paper stack schedule-form"><div className="eyebrow">Optional training plan</div>
    <h1>When can you practice?</h1><p>Choose time for short drills. Full tests are optional and need a separate block of time.</p>
    <div className="goal-fields"><label>Test date<input type="date" value={date} min={today} onChange={e=>pick(e.target.value)}/></label>
      <label>Drill length<select value={minutes} onChange={e=>budget(Number(e.target.value))}>{[10,15,20,30].map(n=><option value={n} key={n}>{n} minutes</option>)}</select></label></div>
    <Availability {...{value,change}}/>
    {(!value.days.length||date<=today)&&<small>Choose a future test date and at least one practice day.</small>}
    <div className="row"><button className="btn" disabled={busy||date<=today||!value.days.length} onClick={()=>save()}>Save schedule</button>
      {profile.training?<><button disabled={busy} onClick={()=>save(true)}>Turn off plan</button>{left>0&&<button onClick={()=>editing(false)}>Cancel</button>}</>:<button onClick={()=>open("full")}>Just take a test</button>}</div>
    {error&&<p role="alert" className="error">{error}</p>}</section>;
  const next=sessions.find(s=>!s.done);
  const reason=left<=2?"Keep it light. Review past solutions and check your device and admission details.":left<=14?"Final stretch. Revisit recurring errors and practice pacing.":left<=42?"Focus on misses, then check them again with fresh questions.":"Build coverage across subjects and revisit skills when they come due.";
  return <section className="stack">
    {!compact&&<><div className="between"><h1>Training plan</h1><button className="text-link" onClick={()=>editing(true)}>Edit schedule</button></div>
      <div className="plan-intro stack"><div className="eyebrow"><CalendarDays/>{left} {left===1?"day":"days"} until {new Date(profile.testDate+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"})}</div>
      <h2>{left<=2?"Get ready for test day":left<=14?"Review and rehearse":left<=42?"Close the gaps":"Build your foundation"}</h2>
      <p>{reason}</p><small>{profile.minutes||15}-minute drills · {weekdays.filter((_,i)=>profile.training?.days.includes(i)).join(", ")} · {profile.training?.longDay!=null?"Occasional "+["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][profile.training.longDay]+" tests":"Full tests on demand"}</small></div></>}
    <div className="paper stack">
      <div className="between"><h3>{compact?"Up next in your plan":"Your schedule"}</h3>{compact&&<button className="text-link" onClick={()=>open("plan")}>View plan <ArrowRight/></button>}</div>
      {!sessions.length&&<div><p>No selected days left before your test. Review past answers and check your test-day details.</p><button className="text-link" onClick={()=>open("basics")}>Open SAT basics</button></div>}
      {(compact&&next?[next]:sessions.slice(0,compact?1:limit)).map(s=>{
        const topic=skills.find(k=>k.id===s.skill);
        const count=topic?Math.min(plan.fresh[topic.id]?.count||0,Math.floor((profile.minutes||15)*60/(topic.test==="Math"?2100/22:1920/27))):0;
        const label=new Date(s.date+"T12:00:00").toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric"});
        const full=s.mode==="full",review=s.mode==="review"||(!full&&!count);
        return <div className="session-line" key={s.date}><b>{s.date===today?"Today":label}</b>
          <div><b>{s.title}</b><small>{s.done?"Practice completed":full?"98 questions · 2 hr 24 min":review?"Review solutions and notes":topic?.subsection+" · "+count+" questions"}</small></div>
          {s.done?<a className="text-link" href={"/test?id="+s.done}>See report</a>:s===next&&<button className="btn compact" onClick={()=>full?open("full"):review?open(history.some(h=>h.demo===demo&&h.complete)?"reports":"basics"):drill(topic!.id,count)}>{full?"Set up test":review?"Review":"Set up drill"}</button>}</div>;
      })}
      {!compact&&sessions.length>limit&&<button className="text-link" onClick={()=>more(limit+12)}>Show more dates</button>}
      {!compact&&<small>Topics update after practice. Any practice completed on a short session day counts toward it. {left>366?"Showing the next 12 months.":""}</small>}
    </div></section>;
}
