"use client";
import { ArrowRight, ChartColumn } from "lucide-react";
import { useWorkspace, useResource, Waiting } from "@/components/Workspace";
import { prettyDate } from "@/lib/browser";

type Stat={questions:number;accuracy:number;correct:number};
type Results={
  overall:{total_attempts:number;total_questions:number;accuracy:number};
  by_subsection:(Stat & {subsection_id:string})[];
  by_tier:Record<string,Stat>;
  by_type:{subsection_id:string;type_tag:string;accuracy:number;count:number}[];
  recent:{id:string;student:string;bank_name:string;date:string;correct:number;total:number;pct:number}[];
};
export default function Results(){
  const {skills}=useWorkspace();
  const stats=useResource<Results>("/api/analytics");
  const data=stats.data;
  const skill=(id:string)=>skills.find(s=>s.id===id)?.subsection || id;
  return <div className="stack spacious"><h1>Student results</h1>
    {!data ? <Waiting resource={stats}/> : !data.overall.total_attempts ?
      <article className="paper stack"><span className="tile tone2"><ChartColumn/></span><h2>Send a quiz to see results</h2>
        <p>Open a saved set and create a quiz link. As students submit, see scores and choose what to teach next.</p>
        <div><a className="btn" href="/library">My sets <ArrowRight/></a></div></article> : <>
      <div className="paper between">{[[data.overall.total_attempts,"Submissions"],[data.overall.total_questions,"Questions answered"],[data.overall.accuracy+"%","Overall accuracy"]].map(([v,k])=><div key={k}><b className="price">{v}</b><p>{k}</p></div>)}</div>
      <div className="columns">
        <section className="paper stack"><h3>Skills to revisit</h3><p>Lowest accuracy first. Select a skill to plan a follow-up set.</p>
          {data.by_subsection.map(s=><a key={s.subsection_id} href={"/generate?skill="+s.subsection_id}>
            <div className="between"><span>{skill(s.subsection_id)}</span><small>{s.correct}/{s.questions} · {s.accuracy}%</small></div>
            <progress max={100} value={s.accuracy}/></a>)}
        </section>
        <section className="paper stack"><h3>By difficulty</h3>
          {Object.entries(data.by_tier).map(([tier,s])=><div key={tier}><div className="between"><b>{tier}</b><small>{s.questions?s.correct+"/"+s.questions+" · "+s.accuracy+"%":"No responses"}</small></div><progress max={100} value={s.accuracy}/></div>)}
        </section>
      </div>
      <section className="paper"><h3>Latest submissions</h3>{data.recent.map(a=><div key={a.id} className="entry"><div><b>{a.student}</b><small>{a.bank_name} · {prettyDate(a.date)}</small></div><b>{a.correct}/{a.total} · {a.pct}%</b></div>)}</section>
      <details className="paper"><summary>Question types to revisit</summary>{data.by_type.map(t=><div key={t.subsection_id+t.type_tag} className="entry"><div>{skill(t.subsection_id)}<small>{t.type_tag.replaceAll("-"," ")}</small></div><small>{t.count} responses · {t.accuracy}%</small></div>)}</details>
    </>}
  </div>;
}
