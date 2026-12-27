"use client";
import { ArrowRight, BookOpen, Calculator, ChartColumn, CirclePlus } from "lucide-react";
import { defaultSkill, prettyDate } from "@/lib/browser";
import { useResource, useWorkspace, Waiting } from "@/components/Workspace";
import type { Bank } from "@/lib/store";
import type { Attempt } from "@/lib/attempts";

export default function Home(){
  const {profile,skills}=useWorkspace();
  const banks=useResource<{banks:Bank[]}>("/api/banks?summary=1");
  const attempts=useResource<{attempts:Attempt[]}>("/api/attempts");
  const focus=skills.find(s=>s.id===(profile?.skill || defaultSkill))!;
  const latest=banks.data?.banks[0];
  return <div className="stack spacious">
    <header><div className="eyebrow">Your workspace</div><h1>{profile ? "Welcome, "+profile.name : "Ready for your next lesson?"}</h1></header>
    <a className="paper between" href="/admin"><div><h3>Private review desk</h3><p>Generate drafts, check answers and publish approved questions.</p></div><ArrowRight/></a>
    <article className="starter">
      <div className="stack"><div className="eyebrow">{latest ? "Quick start" : "Your first practice set"}</div>
        <h2>{focus.subsection}</h2><p>5 questions · Mixed difficulty · {profile?.delivery==="print"?"Worksheet":"Online quiz"}</p>
        <div className="row"><a className="btn" href={"/generate?skill="+focus.id}>Customize set <ArrowRight/></a><a className="plain" href="/generate?choose=1">Pick another skill</a></div>
      </div><img src="/art/stride.svg" alt=""/>
    </article>
    <div className="columns">
      <section className="stack">
        <div className="between"><h3>Recent sets</h3><a href="/library" className="text-link small">View all <ArrowRight/></a></div>
        {!banks.data ? <Waiting resource={banks}/> : latest ? <div className="paper listing">
          {banks.data.banks.slice(0,5).map(b=><a className="entry" key={b.id} href={"/library?id="+b.id}>
            <span className={"tile "+(b.subsection_id.startsWith("rw-")?"tone2":"tone1")}>{b.subsection_id.startsWith("rw-")?<BookOpen/>:<Calculator/>}</span>
            <div><b>{b.name}</b><small>{prettyDate(b.created_at)}</small></div><ArrowRight/></a>)}</div> :
          <div className="paper stack"><h3>From a skill to a lesson</h3>
            <p>1. Choose skills and difficulty.</p><p>2. Generate, then check each answer.</p><p>3. Save your set to print or send a quiz.</p>
            <a className="text-link" href="/generate"><CirclePlus/> Create a set</a></div>}
      </section>
      <section className="stack">
        <div className="between"><h3>Latest results</h3><a className="text-link small" href="/analytics">Results <ArrowRight/></a></div>
        {!attempts.data ? <Waiting resource={attempts}/> : attempts.data.attempts.length ? <div className="paper listing">
          {attempts.data.attempts.slice(0,5).map(a=><a className="entry" key={a.id} href="/analytics"><div><b>{a.student || "Anonymous"}</b><small>{a.bank_name}</small></div><b>{a.correct}/{a.total}</b></a>)}</div> :
          <div className="paper stack"><span className="tile tone2"><ChartColumn/></span><h3>See where to focus</h3><p>Once a student submits a quiz, you’ll see their score here and a breakdown by skill in Results.</p></div>}
      </section>
    </div>
  </div>;
}
