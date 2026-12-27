"use client";
import { useState } from "react";
import { useResource,Waiting } from "./Workspace";
import { message,request } from "@/lib/browser";
import { calendarDay } from "@/lib/training";
import type { OfficialScore } from "@/lib/official-scores";
const labels={bluebook:"Bluebook practice",sat:"Official SAT"};
type Scores={scores:OfficialScore[];role:"student"|"parent";canShare:boolean};
export function OfficialScores({learner}:{learner?:string}){
  const endpoint="/api/official-scores"+(learner?"?learner="+encodeURIComponent(learner):"");
  const resource=useResource<Scores>(endpoint);
  const [edit,editing]=useState<string|null>(null),[source,origin]=useState<OfficialScore["source"]>("bluebook");
  const [date,when]=useState(calendarDay(Date.now())),[reading,rw]=useState(""),[math,number]=useState("");
  const [shared,share]=useState(false),[busy,wait]=useState(false),[error,fail]=useState("");
  const [notice,notify]=useState(""),[remove,deleting]=useState<string>();
  const data=resource.data;
  function open(score?:OfficialScore){
    editing(score?.id??"new");origin(score?.source??"bluebook");when(score?.date??calendarDay(Date.now()));
    rw(score?String(score.reading):"");number(score?String(score.math):"");share(score?.shared??false);fail("");notify("");deleting(undefined);
  }
  async function save(action="save",id?:string){
    wait(true);fail("");notify("");
    try{
      await request(endpoint,action==="delete"?{action,id}:{action,id:edit==="new"?undefined:edit,source,date,reading:Number(reading),math:Number(math),shared});
      editing(null);deleting(undefined);notify(action==="delete"?"Score removed.":"Score saved.");resource.reload();
    }catch(e){fail(message(e));}finally{wait(false);}
  }
  if(!data)return <Waiting resource={resource}/>;
  return <section className="paper stack official-history">
    <div className="between"><div><div className="eyebrow">Recorded score reports</div><h2>Official score history</h2></div>
      {edit===null&&<button className="btn compact" onClick={()=>open()}>Add a score</button>}</div>
    <p>Keep your Bluebook practice and official SAT scores here. These entries are entered by you or your family and aren’t independently verified.</p>
    <small>Setwise practice results are separate. They show correct answers, not an official SAT score.</small>
    {notice&&<p role="status" className="success">{notice}</p>}
    {error&&<p role="alert" className="error">{error}</p>}
    {edit!==null&&<form className="stack score-form" onSubmit={e=>{e.preventDefault();void save();}}>
      <div className="goal-fields">
        <label>Score source<select value={source} onChange={e=>origin(e.target.value as OfficialScore["source"])}><option value="bluebook">Bluebook practice</option><option value="sat">Official SAT</option></select></label>
        <label>Test date<input required type="date" max={calendarDay(Date.now())} value={date} onChange={e=>when(e.target.value)}/></label>
        <label>Reading and Writing<input required type="number" min={200} max={800} step={10} value={reading} onChange={e=>rw(e.target.value)}/></label>
        <label>Math<input required type="number" min={200} max={800} step={10} value={math} onChange={e=>number(e.target.value)}/></label>
      </div>
      <p><b>Total {reading&&math?Number(reading)+Number(math):"—"} / 1600</b></p>
      {data.role==="student"&&data.canShare?<label className="row timing-mode"><input type="checkbox" checked={shared} onChange={e=>share(e.target.checked)}/>Share this entry with my parent</label>:
        <small>{data.role==="parent"?"Your child can see scores you record. You can edit only your own entries.":"Entries stay in your personal score history."}</small>}
      <div className="row"><button className="btn" disabled={busy}>{busy?"Saving…":"Save score"}</button><button type="button" disabled={busy} onClick={()=>{editing(null);fail("");}}>Cancel</button></div>
    </form>}
    {!data.scores.length&&edit===null&&<p>No scores recorded yet. Add one whenever you have a score report. This is optional.</p>}
    {data.scores.map(s=><article key={s.id} className="score-entry">
      <div className="between"><div><b>{labels[s.source]}</b><small>{new Date(s.date+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"})} · {s.recordedBy==="parent"?"Parent-entered":"Student-entered"}</small></div><strong>{s.reading+s.math}<small> / 1600</small></strong></div>
      <div className="row"><span>Reading and Writing <b>{s.reading}</b></span><span>Math <b>{s.math}</b></span></div>
      <small>{s.recordedBy==="parent"?"Visible to parent and student":s.shared?"Shared with parent":"Private to student"}</small>
      {s.recordedBy===data.role&&<div className="row"><button disabled={busy} className="text-link" onClick={()=>open(s)}>Edit score</button><button disabled={busy} onClick={()=>deleting(s.id)}>Remove score</button></div>}
      {remove===s.id&&<div className="note" role="alert"><p>Remove this score entry? Your Setwise results will stay saved.</p><div className="row"><button className="btn compact" disabled={busy} onClick={()=>save("delete",s.id)}>Confirm removal</button><button disabled={busy} onClick={()=>deleting(undefined)}>Keep score</button></div></div>}
    </article>)}
  </section>;
}
