"use client";
import { useState } from "react";
import { reasons,type Reason } from "@/lib/reflection";
import { request, message } from "@/lib/browser";
import { Brand } from "./Brand";
import { Question, Solution } from "./Question";
import type { PublicExam } from "@/lib/exam";
import { tiers } from "@/lib/difficulty";
import type { Skill } from "@/lib/browser";
export function Report({exam,skills}:{exam:PublicExam;skills:Skill[]}){
  const modules=exam.results!;
  const all=modules.flatMap(m=>m.questions);
  const scored=all.filter(r=>r.scored);
  const right=scored.filter(r=>r.correct).length,blank=scored.filter(r=>!r.response.answer).length;
  const [filter,select]=useState("Missed");
  const labels=new Map(skills.map(s=>[s.id,s.subsection]));
  const groups=[...new Set(scored.map(g=>g.question.subsection_id!))].map(id=>{
    const rows=scored.filter(q=>q.question.subsection_id===id);
    const right=rows.filter(r=>r.correct).length;
    return {id,right,total:rows.length,rate:right/rows.length};
  }).sort((a,b)=>a.rate-b.rate||b.total-a.total);
  const [reflections,set]=useState<Record<string,Reason>>({});
  const [busy,wait]=useState(false),[error,fail]=useState("");
  async function reflect(module:number,index:number,id:string,reason:Reason){
    wait(true);fail("");
    try{await request("/api/exams",{id:exam.id,module,index,reason});set(old=>({...old,[id]:reason}));}
    catch(e){fail(message(e));}finally{wait(false);}
  }
  const link=(skill:string)=>"/learn?tab=drill&skill="+encodeURIComponent(skill)+(exam.demo?"&demo=1":"");
  const affected=all.filter(q=>filter==="All"||filter==="Missed"&&!q.correct&&q.scored||filter==="Marked"&&q.response.marked);
  return <div className="wrap"><header className="bar"><Brand home="/learn"/><a className="text-link" href="/learn?tab=reports">My reports</a></header>
    <main className="reading stack spacious report">
      <div><div className="eyebrow">Practice report{exam.demo?" · Local sample":""}</div><h1>{exam.title}</h1></div>
      <section className="paper stack"><h2>{right} / {scored.length} correct · {Math.round(100*right/scored.length)}%</h2>
        <p>{scored.length-right-blank} incorrect · {blank} unanswered{exam.mode==="full"?" · 8 unscored":""}</p>
        {exam.mode==="full"&&<small>Raw practice results. No official SAT scale conversion. Each section adapts independently based on an ability estimate from its first module. Unscored questions don’t affect your score or route.</small>}
        {[...new Set(modules.map(m=>m.section))].map(s=>{
          const rows=modules.filter(m=>m.section===s);
          return <div key={s}><h3>{s} · {rows.reduce((n,m)=>n+m.correct,0)}/{rows.reduce((n,m)=>n+m.total,0)}</h3>
            {rows.map(m=><div className="entry" key={m.number}><div>{exam.mode==="full"?"Module "+m.number+" · "+m.route:exam.mode==="check"?"Starting check":"Drill"}
              <small>{m.counts[0]} easy · {m.counts[1]} medium · {m.counts[2]} hard{exam.mode==="full"?" including pretest":""}</small></div><b>{m.correct}/{m.total} scored</b></div>)}</div>;
        })}
        {exam.mode==="check"&&<p>This short check samples eight areas. Use the results to choose a starting point. A single miss doesn’t establish a weak skill.</p>}
        <a className="btn" href={"/learn"+(exam.demo?"?demo=1":"")}>See today’s plan</a>
        {right<scored.length&&<a className="text-link" href={link(groups[0].id)}>Practice {labels.get(groups[0].id)}</a>}
        {exam.mode!=="check"&&<a href={"/learn?tab="+exam.mode+(exam.demo?"&demo=1":"")} className="text-link">Generate another {exam.mode==="full"?"test":"drill"}</a>}
      </section>
      <section className="paper stack"><h3>Accuracy by difficulty</h3>{tiers.map(t=>{
        const rows=scored.filter(q=>q.question.tier===t),n=rows.filter(q=>q.correct).length;
        return <div key={t}><div className="between"><b>{t}</b><small>{rows.length?n+"/"+rows.length+" · "+Math.round(100*n/rows.length)+"%":"No scored questions"}</small></div><progress max={rows.length||1} value={n}/></div>;
      })}
      <details><summary>Skill breakdown · weakest first</summary>{groups.map(g=><a key={g.id} href={link(g.id)} className="entry"><div>{labels.get(g.id)}<small>Start drill →</small></div>{g.right}/{g.total}</a>)}</details></section>
      <div className="between"><h2>Answer review</h2><div className="segments">{["Missed","Marked","All"].map(k=><button key={k} aria-pressed={filter===k} onClick={()=>select(k)}>{k}</button>)}</div></div>
      {!affected.length&&<p>{filter==="Missed"?"No missed scored questions.":"No questions marked."}</p>}
      {error&&<p role="alert">{error}</p>}
      {modules.map((m,j)=>m.questions.map((r,i)=>affected.includes(r)&&<article key={r.question.item_id} className="paper stack">
        <small>{m.section} · Module {m.number} · Q{i+1} · {r.question.tier}{!r.scored?" · Unscored":""}</small>
        <b className={r.correct?"checked":"flag"}>{r.correct?"Correct":"Missed"} · Your response: {r.response.answer||"Blank"}</b>
        <Question item={r.question} answer={r.response.answer}/><Solution item={r.question}/>
        {r.scored&&!r.correct&&<div className="note stack"><label>What tripped you up?<select disabled={busy} value={reflections[r.question.item_id]||r.response.reason||""}
          onChange={e=>reflect(j+1,i,r.question.item_id,e.target.value as Reason)}>
          <option value="" disabled>Choose a reason · optional</option>{Object.entries(reasons).map(([key,[name]])=><option key={key} value={key}>{name}</option>)}
          </select></label>
          {(reflections[r.question.item_id]||r.response.reason)&&<p>{reasons[(reflections[r.question.item_id]||r.response.reason)!][1]}</p>}</div>}
        {r.response.note&&<p>Note: {r.response.note}</p>}
      </article>))}
    </main></div>;
}
