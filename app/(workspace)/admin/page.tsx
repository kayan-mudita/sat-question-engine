"use client";
import { useRef,useState } from "react";
import { useWorkspace,useResource,Waiting } from "@/components/Workspace";
import { Question,Solution } from "@/components/Question";
import { request,message } from "@/lib/browser";
import { buildSet,row } from "@/lib/build-set";
import { tiers } from "@/lib/difficulty";
import type { Item,Lever,Tier } from "@/lib/specpack";

type Index={sets:{id:string;name:string;count:number}[];count:number;stock:{skill:string;tier:Tier}[]};
type Evidence={label:string;reference?:{median:number;n:number;min:number;max:number};types:Record<string,string>;definitions:Record<string,string>;
  limits:{easy_max:number;medium_max:number};levers:Lever[];overrides?:{condition:string;action:string}[]};
type Entry={item:Item;live?:Tier;eligible:boolean;rated?:{tier:Tier;total:number}};
type Batch={revision?:string;skills:Record<string,Evidence>;questions:Entry[]};
export default function Desk(){
  const {skills}=useWorkspace();
  const index=useResource<Index>("/api/editor");
  const [set,open]=useState(""),[subject,section]=useState("Math"),[domain,group]=useState(""),[skill,pick]=useState("");
  const [count,size]=useState(10),[mix,tier]=useState("Mixed"),[running,work]=useState(false);
  const [status,note]=useState(""),[error,fail]=useState("");
  const control=useRef<AbortController>();
  const domains=[...new Set(skills.filter(s=>s.test===subject).map(s=>s.domain))];
  const list=skills.filter(s=>s.domain===(domain||domains[0])&&s.test===subject);
  const topic=list.find(s=>s.id===skill)||list[0];
  async function generate(){
    if(running||!topic||!Number.isInteger(count)||count<1||count>1000)return;
    const ctl=new AbortController();control.current=ctl;work(true);fail("");open("");
    let saved=0,last="",pending:Item[]=[];
    async function flush(){
      if(!pending.length)return;
      const name=topic.subsection+" · "+(saved+1)+"–"+(saved+pending.length)+" · "+new Date().toLocaleString();
      const result=await request("/api/banks",{name,subsection_id:topic.id,items:pending});
      saved+=pending.length;last=result.id;pending=[];
    }
    try{
      const weights={easy:mix==="Mixed"?20:mix==="Easy"?100:0,hard:mix==="Mixed"?20:mix==="Hard"?100:0,mc:80};
      while(saved<count&&!ctl.signal.aborted){
        note(saved+" / "+count+" saved. Generating…");
        await buildSet([row(topic.id,Math.min(20,count-saved))],weights,ctl.signal,q=>{
          pending.push(q);note((saved+pending.length)+" / "+count+" drafted · "+saved+" saved");
        },note);
        await flush();
      }
    }catch(e){
      if(!ctl.signal.aborted)fail(message(e));
      if(pending.length)try{await flush();}catch{fail("Could not save the last group. Check My sets before retrying.");}
    }finally{
      work(false);note(saved+" drafts saved. Review before publishing.");index.reload();
      if(last)open(last);
    }
  }
  const stock=index.data?.stock||[];
  return <main className="stack spacious"><div><div className="eyebrow">Editor only</div><h1>Review desk</h1><p>Draft in advance. Only approved questions enter the student catalog.</p></div>
    <details className="paper" open={!set}><summary>Generate a batch</summary>
      <form className="stack inset" onSubmit={e=>{e.preventDefault();void generate();}}>
        <div className="goal-fields"><label>Subject<select disabled={running} value={subject} onChange={e=>{section(e.target.value);group("");pick("");}}>
          <option>Math</option><option>Reading and Writing</option></select></label>
          <label>Category<select disabled={running} value={domain||domains[0]} onChange={e=>{group(e.target.value);pick("");}}>{domains.map(d=><option key={d}>{d}</option>)}</select></label></div>
        <label>Subcategory<select disabled={running} value={topic?.id} onChange={e=>pick(e.target.value)}>{list.map(s=><option key={s.id} value={s.id}>{s.subsection}</option>)}</select></label>
        <div className="goal-fields"><label>Draft count<input type="number" min={1} max={1000} required value={count||""} disabled={running} onChange={e=>size(Number(e.target.value))}/></label>
          <label>Difficulty<select disabled={running} value={mix} onChange={e=>tier(e.target.value)}>{["Mixed",...tiers].map(t=><option key={t}>{t}</option>)}</select></label></div>
        <small>Up to 1,000 requests, subject to your allowance. Keep this tab open. Groups of 20 save to My sets. Stop to save a partial group. Local substitutes may repeat examples.</small>
        {running?<button type="button" className="btn outline" onClick={()=>control.current?.abort()}>Stop and save</button>:<button className="btn">Generate drafts</button>}
      </form></details>
    {status&&<p role="status">{status}</p>}{error&&<p className="error">{error}</p>}
    {!index.data?<Waiting resource={index}/>:<>
      <details className="paper"><summary>{index.data.count} published · Inventory by difficulty</summary>
        {["Reading and Writing","Math"].map((test,i)=><div key={test} className="entry"><b>{test}</b><div>{tiers.map((t,j)=><small key={t}>{t} · {stock.filter(q=>q.tier===t&&q.skill.startsWith("rw-")===(i===0)).length} / {[[380,480,380],[320,380,320]][i][j]}</small>)}</div></div>)}
        <small>Minimum stock for twenty fresh forms across both routes. Format, domain balance and drills may require more.</small></details>
      <label>Review a set or browse the catalog<select value={set} onChange={e=>open(e.target.value)}><option value="">Choose a collection</option>
        <option value="published">Published catalog ({index.data.count})</option>
        {index.data.sets.map(b=><option key={b.id} value={b.id}>{b.name} ({b.count})</option>)}</select></label>
    </>}
    {set&&<Queue key={set} id={set} reload={index.reload}/>}
  </main>;
}
function Queue({id,reload}:{id:string;reload:()=>void}){
  const res=useResource<Batch>("/api/editor?set="+encodeURIComponent(id));
  const [changes,record]=useState<Record<string,Tier>>({});
  const [filter,search]=useState(""),[at,go]=useState(0),[pending,only]=useState(false);
  if(!res.data)return <Waiting resource={res}/>;
  const data=res.data;
  const items=data.questions.map(r=>changes[r.item.item_id]?{...r,live:changes[r.item.item_id]}:r).filter(({item:q,live})=>(!pending||!live)&&
    [q.item_id,q.stem,q.passage,q.tier,data.skills[q.subsection_id!]?.label].join(" ").toLowerCase().includes(filter.trim().toLowerCase()));
  const current=Math.min(at,Math.max(items.length-1,0));
  const entry=items[current];
  return <div className="stack">
    <input aria-label="Search questions" placeholder="Search by skill, passage, difficulty or ID" value={filter} onChange={e=>{search(e.target.value);go(0);}}/>
    {id!=="published"&&<div className="between"><label className="row timing-mode"><input type="checkbox" checked={pending} onChange={e=>{only(e.target.checked);go(0);}}/>Unpublished only</label><a href={"/library?id="+id} className="text-link">Edit set or export CSV</a></div>}
    {!entry?<p>No matching questions.</p>:<>
      <div className="between"><button disabled={!current} onClick={()=>go(current-1)}>← Previous</button><b>{current+1} of {items.length}</b><button disabled={current+1>=items.length} onClick={()=>go(current+1)}>Next →</button></div>
      <Inspect key={entry.item.item_id} {...{entry,id}} reload={tier=>{record({...changes,[entry.item.item_id]:tier});reload();}} evidence={data.skills[entry.item.subsection_id!]} revision={data.revision}/>
    </>}
  </div>;
}
function Inspect({entry,id,evidence:sp,revision,reload}:{entry:Entry;id:string;evidence:Evidence;revision?:string;reload:(tier:Tier)=>void}){
  const {item:q,rated}=entry;
  const [answer,select]=useState(""),[revealed,reveal]=useState(false),[tier,rate]=useState(entry.live||q.tier);
  const [correct,result]=useState<boolean>(),[error,fail]=useState(""),[busy,wait]=useState(false);
  const words=q.passage?.trim().split(/\s+/).length||0;
  async function act(action:"check"|"publish"){
    wait(true);fail("");
    try{
      const res=await request("/api/editor",{action,set:id,id:q.item_id,revision,answer,tier});
      if(action==="check"){result(res.correct);reveal(true);}
      else reload(tier);
    }catch(e){fail(message(e));}finally{wait(false);}
  }
  return <article className="review-grid">
    <section className="paper stack"><div className="between"><b>{sp?.label}</b><small>{entry.live?"Published · "+entry.live:"Private draft"}</small></div>
      <Question item={q} answer={answer} select={!revealed?select:undefined}/>
      {revealed?<>{correct!==undefined&&<b>{correct?"Correct":"Check your response"}</b>}<Solution item={q}/></>:<div className="row">
        {id!=="published"&&<button className="btn" disabled={!answer.trim()||busy} onClick={()=>act("check")}>Check answer</button>}
        <button className="text-link" onClick={()=>reveal(true)}>Reveal solution</button></div>}
    </section>
    <aside className="paper stack"><div className="eyebrow">Construction review</div>
      {!revealed?<p>Try the question first. Reveal the solution to inspect the design, difficulty and answer checks.</p>:<>
        <h3>{q.tier} · {q.type_tag.replaceAll("-"," ")}</h3>
        <p>{sp?.types[q.type_tag]||"No type definition recorded."}</p>
        {sp?.reference&&<div className="note"><b>{words} passage words</b><p>Reference median {sp.reference.median} · range {sp.reference.min}–{sp.reference.max} across {sp.reference.n} examples.</p>
          {(words<sp.reference.min||words>sp.reference.max)&&<b>Outside the reference sample. Check length and relevance.</b>}</div>}
        <b>{rated?"Rubric · "+rated.total+" points → "+rated.tier:"No complete rubric scores. Rate manually."}</b>
        {sp&&<details><summary>Difficulty criteria</summary><small>Easy up to {sp.limits.easy_max} · Medium up to {sp.limits.medium_max} · Hard above</small>
          {sp.levers.map(l=><div className="inset" key={l.name}><b>{l.name} · {q.qa?.lever_scores?.[l.name]??"Unrated"}</b>
            <p>0 · {l.score_0}</p><p>1 · {l.score_1}</p><p>2 · {l.score_2}</p></div>)}
          {sp.overrides?.map(r=><p key={r.condition}>{r.condition} → {r.action}</p>)}</details>}
        {q.format==="MC"&&<details open><summary>Distractor review</summary>{["A","B","C","D"].filter(k=>k!==q.key).map(k=>{
          const code=q.qa?.distractor_archetypes?.[k];
          return <p key={k}><b>{k}</b> · {code?(sp?.definitions[code]||code):"No error pattern recorded."}</p>;
        })}</details>}
        <p>Answer check · {q.qa?.verification||"No check stored"}</p>
        {q.qa?.verify_notes?.map((n,i)=><small key={i}>{n}</small>)}
        {id!=="published"&&(entry.eligible?<><label>Reviewed difficulty<select value={tier} onChange={e=>rate(e.target.value as Tier)}>{tiers.map(t=><option key={t}>{t}</option>)}</select></label>
          <button className="btn" disabled={busy||entry.live===tier} onClick={()=>act("publish")}>{entry.live===tier?"Published":"Approve and publish"}</button>
          <small>This makes the reviewed version available for future student practice. CSV approvals are managed separately in My sets.</small></>:<p className="error">Repair the answer, explanation, checks or passage length (25–150 words) in My sets first.</p>)}
      </>}{error&&<p role="alert" className="error">{error}</p>}</aside>
  </article>;
}
