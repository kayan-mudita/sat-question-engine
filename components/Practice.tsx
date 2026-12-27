"use client";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Brand } from "./Brand";
import { Question, Solution } from "./Question";
import { useResource } from "./Workspace";
import { request, message } from "@/lib/browser";
import type { studentBank } from "@/lib/quiz-access";
import type { Item } from "@/lib/specpack";

type Score={correct:number;total:number;per_item:{correct:boolean}[];review:Pick<Item,"key"|"rationale">[]};
export function Practice({id,token}:{id:string;token?:string}){
  const resource=useResource<{bank:ReturnType<typeof studentBank>}>("/api/quiz?bank="+encodeURIComponent(id)+(token?"&token="+encodeURIComponent(token):""));
  const [student,name]=useState("");
  const [answers,answer]=useState<Record<string,string>>({});
  const [index,go]=useState(-1);
  const [score,grade]=useState<Score>();
  const [busy,wait]=useState(false);
  const [error,fail]=useState("");
  const bank=resource.data?.bank;
  const item=bank?.items[index];
  const count=bank?.items.length || 0;
  const complete=bank?.items.filter(i=>answers[i.item_id]?.trim()).length || 0;
  async function submit(){
    wait(true);fail("");
    try{grade(await request<Score>("/api/attempts",{bank_id:id,token,answers,student:student.trim() || undefined,revision:bank?.created_at}));window.scrollTo(0,0);}
    catch(e){fail(message(e));}finally{wait(false);}
  }
  function jump(i:number){go(i);window.scrollTo(0,0);}
  return <div className="wrap"><header className="bar"><Brand/><b>Practice quiz</b></header>
    <main className="reading stack quiz">
      {!bank ? resource.error ? <div className="paper stack"><h2>This quiz couldn’t open.</h2><p>Retry or ask your tutor for a fresh link.</p><button className="btn" onClick={resource.reload}>Try again</button></div> : <p>Opening quiz…</p> :
      score ? <><div className="paper stack"><div className="eyebrow">Practice complete</div><h1>{score.correct} out of {score.total} correct</h1><p>Your tutor can see your score. Review your answers below.</p>
        <button className="btn outline" onClick={()=>{grade(undefined);answer({});jump(-1);}}>Practice again</button></div>
        {bank.items.map((q,i)=><article key={q.item_id} className="paper stack">
          <b>Question {i+1} · {score.per_item[i].correct?"Correct":"Incorrect"}</b>
          <Question item={q} answer={answers[q.item_id]}/><Solution item={score.review[i]}/></article>)}</> :
      index===-1 ? <div className="paper stack"><div className="eyebrow">{count} question{count!==1?"s":""}</div><h1>{bank.name}</h1>
        <p>You can change your answers until you submit. Your tutor will see your name, score, and which questions you got right.</p>
        <label>First name or nickname (optional)<input value={student} maxLength={80} onChange={e=>name(e.target.value)}/></label>
        <button className="btn" onClick={()=>jump(0)}>Start practice <ArrowRight/></button></div> :
      <><div className="between"><b>{bank.name}</b><small>{complete} of {count} answered</small></div><progress max={count} value={complete}/>
        <section className="paper stack">{item ? <><h3>Question {index+1}</h3><Question item={item} answer={answers[item.item_id]} select={v=>answer({...answers,[item.item_id]:v})}/></> :
        <><h2>Ready to submit?</h2><p>{complete===count?"You’ve answered every question.":"Choose each unanswered question below to finish."}</p>
          <div className="row">{bank.items.map((q,i)=><button key={q.item_id} disabled={busy} className="btn outline compact" onClick={()=>jump(i)}>{i+1} · {answers[q.item_id]?.trim() || "Unanswered"}</button>)}</div></>}
          {error && <div className="error" role="alert">{error}</div>}
          <div className="between"><button disabled={busy||index===0} onClick={()=>jump(index-1)}>Previous</button>
            {item ? <button className="btn" onClick={()=>jump(index+1)}>{index+1===count?"Review":"Next"}<ArrowRight/></button> :
              <button disabled={busy||complete!==count} className="btn" onClick={submit}>{busy?"Submitting…":"Submit answers"}</button>}</div>
        </section></>}
    </main></div>;
}
