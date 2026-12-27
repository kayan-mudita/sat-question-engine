"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Plus, X } from "lucide-react";
import { useResource, useWorkspace, SkillSelect } from "./Workspace";
import { defaultSkill, message, request, type Skill } from "@/lib/browser";
import { figureCapable } from "@/lib/figure-capable";
import { supportsSourcePassages } from "@/lib/rw-source";
import { buildSet, row, type Row } from "@/lib/build-set";
import type { Item } from "@/lib/specpack";
import type { Preset } from "@/lib/orgconfig";
import { Review } from "./Question";

function SkillRow({skills,value,change,remove}:{skills:Skill[];value:Row;change:(row:Row)=>void;remove?:()=>void}){
  const current=skills.find(s=>s.id===value.skill)!;
  const types=useResource<{type_tags:{tag:string;definition:string}[]}>("/api/specs?id="+current.id);
  return <div className="stack skill">
    <div className="between"><div className="segments">{["Math","Reading and Writing"].map(t=>
      <button type="button" key={t} aria-pressed={current.test===t} onClick={()=>{if(t!==current.test)change(row(skills.find(s=>s.test===t)!.id,value.count));}}>{t.replace("and","&")}</button>)}</div>
      {remove && <button type="button" aria-label="Remove skill" onClick={remove}><X/></button>}</div>
    <div className="skill-input"><label>Skill<SkillSelect skills={skills.filter(s=>s.test===current.test)} selected={value.skill} onChange={s=>change(row(s,value.count))}/></label>
      <label>Questions<input type="number" required min={1} max={100} value={value.count||""} onChange={e=>change({...value,count:Number(e.target.value)})}/></label></div>
    <details><summary>More options</summary><div className="stack inset">
      <label>Question type<select value={value.tag || ""} onChange={e=>change({...value,tag:e.target.value})}><option value="">Any type</option>{types.data?.type_tags.map(t=><option key={t.tag} value={t.tag}>{t.definition || t.tag}</option>)}</select></label>
      {types.error && <small>Question types unavailable</small>}
      <label>Suggested topic<input value={value.keyword||""} placeholder="For example, sports" maxLength={200} onChange={e=>change({...value,keyword:e.target.value})}/></label>
      {figureCapable(current) && <label className="row"><input type="checkbox" checked={!!value.figure} onChange={e=>change({...value,figure:e.target.checked})}/>Require a diagram, graph or table</label>}
      {supportsSourcePassages(value.skill) && <label className="row"><input type="checkbox" checked={!!value.source} onChange={e=>change({...value,source:e.target.checked})}/>Prefer public-domain passages</label>}
    </div></details>
  </div>;
}
export function Composer({initial,mixed,choose}:{initial?:string;mixed?:boolean;choose?:boolean}){
  const {skills,profile}=useWorkspace();
  const presets=useResource<{presets:Preset[]}>("/api/presets");
  const first=skills.find(s=>s.id===initial)?.id || (!choose && profile?.skill) || defaultSkill;
  const [rows,setRows]=useState<Row[]>(mixed?[row(defaultSkill,3),row("alg-linear-functions",2)]:[row(first)]);
  const [mix,setMix]=useState({easy:20,hard:20,mc:80});
  const [items,setItems]=useState<Item[]>([]);
  const [name,title]=useState("");
  const [working,setWorking]=useState(false);
  const [locked,lock]=useState(false);
  const [error,fail]=useState("");
  const [notice,note]=useState("");
  const [review,setReview]=useState(false);
  const [presetName,label]=useState("");
  const active=useRef<AbortController|null>(null);
  const count=rows.reduce((n,r)=>n+r.count,0);
  const suggested=rows.length>1?"Mixed SAT practice":skills.find(s=>s.id===rows[0].skill)!.subsection;
  useEffect(()=>()=>active.current?.abort(),[]);
  useEffect(()=>{
    if(!items.length && !working) return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true;};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[items.length,working]);
  async function generate(){
    if(active.current || count>200 || mix.easy+mix.hard>100) return;
    const control=new AbortController();
    active.current=control;setWorking(true);setReview(true);setItems([]);fail("");note("");title(suggested);
    window.scrollTo(0,0);
    try{await buildSet(rows,mix,control.signal,item=>setItems(prev=>[...prev,item]),note);}
    catch(e){if(control.signal.aborted)note("Stopped. You can save any completed questions.");else fail(message(e));}
    finally{active.current=null;setWorking(false);}
  }
  async function save(){
    lock(true);fail("");
    try{
      const result=await request("/api/banks",{items,name:name.trim(),subsection_id:rows.length===1?rows[0].skill:"mixed",params:{rows,mix}});
      setItems([]);setTimeout(()=>location.assign("/library?id="+result.id+"&saved=1"),50);
    }catch(e){fail(message(e));lock(false);}
  }
  async function preset(){
    if(!presetName.trim())return;
    try{await request("/api/presets",{name:presetName,subsection_id:rows[0].skill,count,...mix});presets.reload();label("");note("Saved your skill and difficulty settings.");}
    catch(e){fail(message(e));}
  }
  function usePreset(id:string){
    const p=presets.data?.presets.find(p=>p.id===id);
    if(!p || !skills.some(s=>s.id===p.subsection_id))return;
    setRows([row(p.subsection_id!,p.count)]);setMix({easy:p.easy,hard:p.hard,mc:p.mc});note("");fail("");
  }
  const feedback=<>{error && <div role="alert" className="error">{error}</div>}{notice && <div role="status" className="note">{notice}</div>}</>;
  if(review) return <div className="stack reading">
    <div className="between"><h1>{working ? "Building your set…" : "Review questions"}</h1>
      {working ? <button className="btn outline" onClick={()=>active.current?.abort()}>Stop</button> :
        <button disabled={locked} onClick={()=>{if(!items.length || confirm("Discard these questions and change settings?")){setItems([]);setReview(false);fail("");note("");}}}>Change settings</button>}</div>
    <div role="status">{items.length} of {count} question{count!==1?"s":""} {working ? "ready" : "in this set"}</div>
    {working && <progress max={count} value={items.length}/>}
    {feedback}
    {!working && !!items.length && <div className="paper stack"><label>Set name<input maxLength={150} value={name} onChange={e=>title(e.target.value)}/></label>
      <small>Check the answer and explanation for each question. Replacements use one question from your plan.</small>
      <button className="btn" disabled={locked || !name.trim()} onClick={save}>Save to My sets <ArrowRight/></button></div>}
    <Review items={items} update={working?undefined:setItems} lock={lock}/>
    {!working && !!items.length && <button className="btn" disabled={locked || !name.trim()} onClick={save}>Save to My sets <ArrowRight/></button>}
  </div>;
  const invalid=count>200 || mix.easy+mix.hard>100;
  return <form className="stack spacious" onSubmit={e=>{e.preventDefault();void generate();}}>
    <header><div className="eyebrow">New practice set</div><h1>What should we practice?</h1></header>
    <div className="columns composer"><div className="stack">
      <section className="paper stack"><div className="between"><h3>Choose skills</h3>
        {!!presets.data?.presets.length && <select className="fit" value="" aria-label="Use a preset" onChange={e=>usePreset(e.target.value)}><option value="" disabled>Use a preset</option>{presets.data.presets.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>}</div>
        {rows.map((value,i)=><SkillRow key={i} value={value} skills={skills} change={r=>setRows(rows.map((old,n)=>i===n?r:old))}
          remove={rows.length>1?()=>setRows(rows.filter((_,n)=>n!==i)):undefined}/>)}
        <button className="text-link" type="button" onClick={()=>setRows([...rows,row(skills.find(s=>!rows.some(r=>r.skill===s.id))?.id||defaultSkill,3)])}><Plus/>Add another skill</button>
      </section>
      <section className="paper stack"><h3>Difficulty</h3>
        <div className="segments">{[["Mixed",20,20],["Easy",100,0],["Medium",0,0],["Hard",0,100]].map(([label,e,h])=>
          <button type="button" key={label} aria-pressed={mix.easy===e && mix.hard===h} onClick={()=>setMix({...mix,easy:Number(e),hard:Number(h)})}>{label}</button>)}</div>
        <details><summary>Adjust difficulty and format</summary><div className="stack inset">
          {(["easy","hard","mc"] as const).map(k=><label key={k}>{k==="mc"?"Multiple choice in Math":k==="easy"?"Easy":"Hard"} · {mix[k]}%
            <input type="range" min={0} max={100} step={5} value={mix[k]} onChange={e=>setMix({...mix,[k]:Number(e.target.value)})}/></label>)}
          <small>Remaining questions are medium. Reading & Writing is always multiple choice.</small>
        </div></details>
        {rows.length===1 && <details><summary>Save as a preset</summary><div className="stack inset"><label>Preset name<input maxLength={80} value={presetName} onChange={e=>label(e.target.value)}/></label><small>Saves the skill, count, difficulty and format.</small><button className="text-link" type="button" disabled={invalid || !count} onClick={preset}>Save preset</button></div></details>}
      </section>
    </div>
    <section className="paper stack summary"><div className="eyebrow">Set summary</div><h2>{count} question{count===1?"":"s"}</h2>
      {rows.map((r,i)=><div key={i}>{r.count} × {skills.find(s=>s.id===r.skill)?.subsection}</div>)}
      <small>Up to {count} question{count!==1?"s":""} from your monthly allowance. Review and edit before sharing as a quiz or worksheet.</small>
      {invalid && <div className="error">{count>200?"Limit your set to 200 questions.":"Easy and hard must add up to 100% or less."}</div>}
      <button className="btn" disabled={invalid || !count}>Generate set <ArrowRight/></button>{feedback}
    </section></div>
  </form>;
}
