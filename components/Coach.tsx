"use client";
import { OfficialScores } from "./OfficialScores";
import type { SponsorSetup } from "@/lib/roster";
import { teaching } from "@/lib/teaching";
import { useState } from "react";
import { ArrowRight, ArrowUpRight, BookOpen, Check, ChevronRight, Copy, Plus, RefreshCw, Users } from "lucide-react";
import { Brand, SignOut } from "./Brand";
import { useResource, Waiting } from "./Workspace";
import { message, prettyDate, request, type Skill } from "@/lib/browser";

type Result={id:string;right:number;total:number};
type Work={id:string;title:string;demo:boolean;created:number;state:string;right?:number;total?:number;skills?:Result[]};
type Learner={setup?:SponsorSetup;id:string;name:string;joined:boolean;lessons:Work[]};
type Roster={setup?:SponsorSetup;limit:number;learners:Learner[];catalog:(Skill&{count:number})[];samples:(Skill&{count:number})[]};
export function Coach({family}:{family:boolean}){
  const resource=useResource<Roster>("/api/coach");
  const [selected,select]=useState(""),[name,write]=useState(""),[invite,show]=useState("");
  const [skill,pick]=useState(""),[tier,rate]=useState("Mixed"),[mode,setMode]=useState(family?"full":"check");
  const [count,number]=useState(5),[source,changeSource]=useState("");
  const [busy,wait]=useState(false),[error,fail]=useState(""),[notice,note]=useState("");
  const [draft,edit]=useState("");
  const data=resource.data;
  const learner=data?.learners.find(l=>l.id===selected)||data?.learners[0];
  const demo=source==="samples"||(!source&&!data?.catalog.length&&!!data?.samples.length);
  const inventory=(demo?data?.samples:data?.catalog)||[];
  const topic=inventory.find(s=>s.id===skill)||inventory[0];
  const label=(id:string)=>[...(data?.catalog||[]),...(data?.samples||[])].find(s=>s.id===id)?.subsection||"Previous skill";
  const latest=learner?.lessons.find(l=>l.skills);
  const weak=latest?.skills?.find(s=>s.right<s.total);
  const cue=weak&&teaching[weak.id];
  const prior=weak&&learner?.lessons.filter(l=>l.id!==latest?.id&&l.demo===latest?.demo)
    .flatMap(l=>l.skills||[]).find(r=>r.id===weak.id);
  const size=Math.min(count,topic?.count||0,30);
  const intent=family?"Family dashboard":(data?.setup?.practice||"Tutor")+" · "+(data?.setup?.focus||"Tutor dashboard");
  const work=data?.learners.flatMap(l=>l.lessons)||[];
  const completed=work.filter(l=>l.total);
  const calendar=(d:string)=>prettyDate(d+"T12:00:00");
  const upcoming=data?.learners.filter(l=>l.setup?.lessonDate&&new Date(l.setup.lessonDate+"T23:59:59").getTime()>=Date.now())||[];
  function choose(id:string){
    select(id);show("");note("");fail("");edit("");setMode(family?"full":"check");pick("");rate("Mixed");
  }
  async function action(action:string){
    wait(true);fail("");note("");
    try{
      const result=await request("/api/coach",{action,name,id:learner?.id,mode,skill:topic?.id,count:size,tier,demo});
      if(result.code){choose(result.id);show(location.origin+"/join#"+result.code);write("");}
      if(action==="assign")note("Assigned to "+learner!.name+". It’s ready on their Today page.");
      if(action==="revoke")choose("");
      resource.reload();
    }catch(e){fail(message(e));}finally{wait(false);}
  }
  async function copy(value:string){
    try{await navigator.clipboard.writeText(value);note("Copied to your clipboard.");}
    catch{fail("Select the text and copy it manually.");}
  }
  function followUp(id:string){
    setMode("drill");pick(id);rate("Mixed");changeSource(latest?.demo?"samples":"catalog");
    number(5);document.getElementById("homework")?.scrollIntoView({block:"center"});
  }
  return <div className="coach">
    <header className="wrap bar"><Brand home="/coach"/><div className="row"><form method="post" action="/api/stripe/portal"><button className="plain">Manage billing</button></form><SignOut/></div></header>
    <main className="wrap stack spacious">
      <div className="between"><div className="stack"><div className="eyebrow"><Users/>{intent}</div>
        <h1>{family?(learner?learner.name+"’s progress":"Support their practice"):"Prepare your next lesson"}</h1></div>
        <button disabled={busy} className="btn compact outline" onClick={()=>{note("");edit("");resource.reload();}}><RefreshCw/> Refresh results</button></div>
      {!data?<Waiting resource={resource}/>:<>
        {family?<section className="family-summary stack">
          <div className="between"><div className="eyebrow">Assigned practice</div><span>{learner?.joined?"Invitation accepted":learner?"Awaiting sign-in":"Add a learner"}</span></div>
          <div className="evidence">
            <div><small>Completed</small><strong>{completed.length} / {work.length}</strong></div>
            <div><small>Latest result</small><strong>{latest?latest.right+" / "+latest.total:"—"}</strong></div>
            <div><small>Family goal</small><strong>{learner?.setup?.target||"—"}</strong></div>
          </div>
          <p>{learner?.setup?.date?"SAT date you entered · "+calendar(learner.setup.date)+". ":""}Only work you assign is shared. Your child’s personal study plan, answers and notes stay private.</p>
        </section>:<section className="stack">
          <div className="evidence">
            <div><small>Active students</small><strong>{data.learners.length} / {data.limit}</strong></div>
            <div><small>Awaiting completion</small><strong>{work.length-completed.length}</strong></div>
            <div><small>Completed assignments</small><strong>{completed.length}</strong></div>
          </div>
          {!!upcoming.length&&<div className="row"><b>Upcoming lessons</b>{upcoming.map(l=><button className="when" key={l.id} onClick={()=>choose(l.id)}>{l.name} · {calendar(l.setup!.lessonDate!)}</button>)}</div>}
        </section>}
        {notice&&<div role="status" className="success">{notice}</div>}
        {error&&<div className="error" role="alert">{error}</div>}
        {invite&&<div className="paper stack invitation"><h3>Give {learner?.name} their own sign-in</h3>
          <p>Share this private link directly. It works once, expires in seven days and gives access to this learner’s history. No email was sent.</p>
          <div className="row"><input aria-label="Private invitation" readOnly value={invite} onFocus={e=>e.target.select()}/><button className="btn compact" onClick={()=>copy(invite)}><Copy/> Copy link</button>
          <button className="plain" onClick={()=>show("")}>Hide</button></div></div>}
        <div className="roster-layout">
          <aside className="paper stack">
            <div className="between"><h3>{family?"Your learner":"Students"}</h3><small>{data.learners.length} / {data.limit} active</small></div>
            {data.learners.map(l=><button className="person" disabled={busy} aria-pressed={l.id===learner?.id} key={l.id} onClick={()=>choose(l.id)}>
              <span className="avatar">{l.name[0].toUpperCase()}</span><span>{l.name}<small>{!l.joined?"Invitation pending":l.lessons[0]?.total?l.lessons[0].right+" / "+l.lessons[0].total+" correct":l.lessons[0]?.state||"Ready for practice"}</small></span><ChevronRight/></button>)}
            {data.learners.length<data.limit&&<form className="stack" onSubmit={e=>{e.preventDefault();void action("add");}}>
              <label>First name or nickname<input placeholder="e.g. Maya" required maxLength={50} value={name} onChange={e=>write(e.target.value)}/></label>
              <button className="btn" disabled={busy||!name.trim()}><Plus/>{family?"Add learner":"Add student"}</button></form>}
            {learner&&<details><summary>Access for {learner.name}</summary>
              <p>Replacing a link cancels any unused invitation. Removing access ends current learner sessions. It preserves the history in storage.</p>
              <button className="text-link" disabled={busy} onClick={()=>action("reissue")}>New invitation</button>
              <button className="plain flag" disabled={busy} onClick={()=>{if(confirm("Remove access for "+learner.name+"?"))void action("revoke");}}>Remove access</button>
            </details>}
          </aside>
          {!learner?<section className="coach-intro stack"><div className="eyebrow">Getting started</div>
            <h2>{family?"Set up a separate practice space.":"Your first assignment in three steps."}</h2>
            {family?<><p><b>1. Add your child.</b> A first name or nickname is enough. Share the invitation privately so they can open it on their own device.</p>
            <p><b>2. Let them get settled.</b> They choose their test date and whether to follow a training plan. Your subscription covers their sign-in.</p>
            <p><b>3. Choose how to help.</b> Assign a full diagnostic when they have 2 hr 24 min free, or try a short drill. You’ll see scores and skill summaries for assigned work only.</p></>:<><p><b>1. Add a learner.</b> Copy their private invitation and share it with them directly.</p>
            <p><b>2. Choose a starting point.</b> Assign a short check, a targeted drill or a complete timed test.</p>
            <p><b>3. Return for results.</b> See assigned work by skill and choose a follow-up. Personal drills and notes stay private.</p></>}
          </section>:<section className="stack">
            <div className="coach-intro stack">
              {!family&&learner.setup&&<small>{[learner.setup.target&&"Goal "+learner.setup.target,learner.setup.date&&"SAT "+calendar(learner.setup.date)].filter(Boolean).join(" · ")}</small>}
              <div className="eyebrow">{family?"Practice update":"Lesson prep"} · {learner.name}</div>
              <h2>{weak?label(weak.id):latest?"Every scored answer was correct":learner.lessons.length?"Waiting for results":family?"Choose a first activity":"Find a starting point"}</h2>
              {latest?<><p>{latest.title} · {latest.right}/{latest.total} correct{latest.demo?" · Sample questions":""}</p>
                {weak?<><p>{learner.name} answered {weak.right} of {weak.total} correctly on this skill. {prior?"The previous assignment on this skill was "+prior.right+"/"+prior.total+".":""}</p>
                  {cue&&!family?<div className="lesson-guide"><b>Teach together</b><p>{cue[0]}</p><b>Check independently</b><p>{cue[1]}</p></div>:<p>Ask them to walk you through their thinking, then try a different example.</p>}
                  <div><button className="btn compact" onClick={()=>followUp(weak.id)}>Prepare follow-up <ArrowRight/></button></div></>:
                  <p>Try a different topic or come back to this one with fresh questions after a few days.</p>}
                {!family&&<button className="text-link" onClick={()=>edit(learner.name+" completed "+latest.title+" with "+latest.right+" of "+latest.total+" scored questions correct. "+(weak?"In our next lesson we’ll revisit "+label(weak.id)+" and check it again with a new example.":"We’ll check whether these skills hold up on another set."))}>Draft a family update <ArrowUpRight/></button>}
                {draft&&<><label>Review before sharing<textarea rows={4} value={draft} onChange={e=>edit(e.target.value)}/></label><button className="text-link" onClick={()=>copy(draft)}>Copy draft</button></>}
              </>:<p>{learner.lessons.length?"Use Refresh results after they finish. Only assigned practice appears here.":family?"You can assign a full diagnostic or leave your child free to choose their own practice. Independent work stays private.":"An eight-question check gives you a first look across both sections."}</p>}
            </div>
            <div className="paper stack" id="homework">
              <h3><BookOpen/> Assign to {learner.name}</h3>
              <div className="segments">{[["check","Starting check"],["drill","Topic drill"],["full","Full test"]].map(([id,label])=><button key={id} aria-pressed={id===mode} onClick={()=>setMode(id)}>{label}</button>)}</div>
              {!!data.samples.length&&<label>Question source<select value={demo?"samples":"catalog"} onChange={e=>changeSource(e.target.value)}>{!!data.catalog.length&&<option value="catalog">Vetted catalog</option>}<option value="samples">Local samples · uncalibrated</option></select></label>}
              {mode==="drill"?<><label>Skill<select value={topic?.id||""} onChange={e=>pick(e.target.value)}>{inventory.map(s=><option value={s.id} key={s.id}>{s.test} · {s.subsection}</option>)}</select></label>
                <div className="goal-fields"><label>Difficulty<select value={tier} onChange={e=>rate(e.target.value)}>{["Mixed","Easy","Medium","Hard"].map(t=><option key={t}>{t}</option>)}</select></label>
                <label>Questions<select value={size} onChange={e=>number(Number(e.target.value))}>{Array.from({length:Math.min(30,topic?.count||0)},(_,i)=><option key={i}>{i+1}</option>)}</select></label></div></>:
                <p>{mode==="check"?"8 questions · 12 min · one per domain":"98 questions · 2 hr 24 min · four adaptive modules including a break"}</p>}
              <div><button className="btn" disabled={busy||!topic} onClick={()=>action("assign")}>Assign practice <ArrowRight/></button></div>
              {!topic&&<p>No published questions available.</p>}
            </div>
            {family&&<OfficialScores key={learner.id} learner={learner.id}/>}
            <article className="paper stack"><h3>Setwise assignment history</h3>
              {!learner.lessons.length&&<p>Results appear here after submission.</p>}
              {learner.lessons.map(l=><div className="stack" key={l.id}><div className="entry"><div><b>{l.title}</b><small>{prettyDate(new Date(l.created).toISOString())} · {l.state}{l.demo?" · Sample":""}</small></div>
                {l.skills&&<b><Check/>{l.right} / {l.total}</b>}</div>
                {l.skills&&<details><summary>Skill breakdown</summary>{l.skills.map(r=><div className="between" key={r.id}>{label(r.id)}<b>{r.right}/{r.total}</b></div>)}</details>}
              </div>)}
            </article>
          </section>}
        </div>
      </>}
    </main>
  </div>;
}
