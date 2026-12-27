import { ArrowRight, BookOpen, Target, FileCheck2, Timer, ArrowUpRight } from "lucide-react";
import { Brand } from "@/components/Brand";
import { PLANS } from "@/lib/plans";
import { Sample } from "@/components/Sample";
import { getSession } from "@/lib/auth";

export default async function Landing() {
  const member=await getSession();
  const start=member?"/dashboard":"/signup?for=student&plan=starter";
  return <>
    <header className="wrap bar public-nav"><Brand/>
      <nav className="row"><a href="/students">Students</a><a href="/parents">Parents</a><a href="/tutors">Tutors</a><a href="#pricing">Pricing</a></nav>
      <div className="row">{!member&&<a href="/login">Sign in</a>}<a className="btn compact" href={start}>{member?"Workspace":"Get started"} <ArrowRight/></a></div>
    </header>
    <main>
      <section className="wrap hero studio-hero">
        <div>
          <div className="eyebrow"><span className="burst">✳</span> Digital SAT practice</div>
          <h1>Your SAT.<br/><em>Your pace.</em></h1>
          <p>Take a full adaptive test, see which skills need work and practice them on your own schedule. Want a plan? Build one around your test date.</p>
          <div className="row"><a className="btn" href={member?start:"/students"}>{member?"Open workspace":"I’m a student"} <ArrowRight/></a>
            <a className="btn outline" href={member?"/dashboard":"/parents"}>I’m a parent</a></div>
          <a className="text-link personal-link" href="#sample">Try a sample question <ArrowUpRight/></a>
        </div>
        <div className="demo-scene">
          <article className="demo-sheet">
            <div className="between"><div className="eyebrow">Training plan</div><small>Example week</small></div>
            <h3>Four weeks to go</h3><p>Focus on linear equations and transitions.</p>
            <div className="teach-note"><b>Tuesday · 15 min</b><p>Practice linear equations</p>
              <b>Thursday · 15 min</b><p>Review transitions</p></div>
            <div className="row"><Timer/><b>Saturday · Full practice test</b></div>
          </article>
        </div>
      </section>
      <section id="workflow"><div className="wrap steps">
        {[[FileCheck2,"Find your baseline","Start with a timed, 98-question diagnostic or jump straight into a drill."],
          [Target,"Pick your focus","See missed questions, read the solutions and try a new example."],
          [BookOpen,"Set your routine","Follow an optional training plan or build another test whenever you’re ready."]].map(([Icon,title,copy],i)=>
          <article key={i}><span className={"tile tone"+i}><Icon/></span><div><h3>{String(title)}</h3><p>{String(copy)}</p></div></article>)}</div>
      </section>
      <section id="family" className="wrap family-block"><img src="/art/stride.svg" alt="" width="340" height="280"/><div className="stack">
        <div className="eyebrow">For families</div><h2>Give them their own space to practice.</h2>
        <p>Cover one student’s access, share a private invitation and see results for the work you assign. Their independent practice and notes stay private.</p>
        <div className="row"><a className="btn" href={member?"/dashboard":"/signup?for=parent&plan=starter"}>Set up family access <ArrowRight/></a></div>
        <a href="/join" className="text-link">Already have an invitation?</a>
      </div></section>
      <Sample/>
      <div className="wrap between paper" id="tutors"><div><h3>Teaching the SAT?</h3><p>Assign practice, review results and prepare your next lesson.</p></div>
        <a className="btn outline" href={member?"/dashboard":"/tutors"}>Explore tutoring <ArrowRight/></a></div>
      <section id="pricing" className="wrap center section"><div className="eyebrow">Monthly plans</div><h2>Who’s practicing?</h2>
        <div className="plans">{[PLANS[0],PLANS[1],PLANS[2]].map((p,i)=>
          <article className={"paper stack"+(i===0?" main-plan":"")} key={p.id}><h3>{["Student or family","Independent tutor","Tutoring studio"][i]}</h3>
          <p>{["One learner. Buy for yourself or sponsor a child.","Invite up to 10 students and plan individual follow-ups.","Manage assigned work for up to 30 learners."][i]}</p>
          <div><b className="price">${p.priceUsd}</b> / month</div>
          <a className="btn" href={member?"/dashboard":"/signup?for="+(i?"tutor":"student")+"&plan="+p.id}>{member?"My workspace":i?"Choose "+p.name:"Study independently"} <ArrowRight/></a>
          {!i&&!member&&<a className="text-link" href="/signup?for=parent&plan=starter">Buy for a child</a>}</article>)}</div>
      </section>
    </main>
    <footer className="wrap bar"><Brand/><small>SAT is a trademark of the College Board, which does not endorse Setwise.</small><a href="/login">Sign in</a></footer>
  </>;
}
