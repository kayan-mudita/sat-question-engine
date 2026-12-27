import { ArrowRight, BookOpen, ChevronRight } from "lucide-react";
import { Brand } from "./Brand";
import { PLANS, type Buyer } from "@/lib/plans";
import { getSession } from "@/lib/auth";

const copy={
  student:{title:"Practice for your SAT.",intro:"Set a baseline with a timed test, pick a topic for today or map out the weeks until test day.",cta:"Start my practice",eyebrow:"For students",
    example:"Your first week",steps:[["01","Find your baseline","Take a full diagnostic when you have 2 hr 24 min, or choose a short drill."],["02","Review your answers","See your results by topic, read solutions and mark what tripped you up."],["03","Try a fresh question","Come back to a skill after a delay. Your optional training plan adjusts to your results."]]},
  parent:{title:"Help them get started.",intro:"Give your child a separate practice space. Follow the work you assign and know what to ask about after a test.",cta:"Set up family access",eyebrow:"For parents",
    example:"Your first assignment",steps:[["01","Invite your child","One subscription covers your child’s practice. Share a private link on their own device."],["02","Choose how to help","Suggest a full diagnostic, send a short exercise or let your child take the lead."],["03","See what needs attention","See completion and scores for assigned work. Personal practice, notes and reflections stay private."]]},
  tutor:{title:"Know what to teach next.",intro:"Give each student their own timed practice. Come to the next lesson with a specific skill to teach and a question to check understanding.",cta:"Set up my roster",eyebrow:"For tutors",
    example:"Your next lesson",steps:[["01","Set up your roster","Choose 10 or 30 learner places. Share a separate invitation with each student."],["02","Assign targeted work","Choose a starting check, a full test or a drill by topic and difficulty."],["03","Prepare a follow-up","Compare assigned results, use a teaching cue and draft an update to share with the family."]]}
};
export async function Audience({role}:{role:Buyer}){
  const member=await getSession(),c=copy[role],plan=PLANS[role==="tutor"?1:0];
  const url=(id:string)=>member?"/dashboard":"/signup?for="+role+"&plan="+id;
  return <><header className="wrap bar public-nav"><Brand/><nav className="row"><a href="/students">Students</a><a href="/parents">Parents</a><a href="/tutors">Tutors</a></nav><a href={member?"/dashboard":"/login"}>{member?"My workspace":"Sign in"} <ChevronRight/></a></header>
    <main className={"wrap audience "+role}><section className="stack"><div className="eyebrow"><BookOpen/>{c.eyebrow}</div><h1>{c.title}</h1><p>{c.intro}</p>
      <div className="row"><a className="btn" href={url(plan.id)}>{member?"Open my workspace":c.cta}<ArrowRight/></a><b>${plan.priceUsd} / month</b></div>
      {role==="tutor"?<a className="text-link" href={url("studio")}>Studio · 30 learners · ${PLANS[2].priceUsd} / month <ArrowRight/></a>:
      <a className="text-link" href={role==="student"?"/join":"/#sample"}>{role==="student"?"I have an invitation":"Try a question"}</a>}</section>
      <section className="audience-card stack"><h2>{c.example}</h2>{c.steps.map(([n,h,p])=><div key={n}><b>{n}</b><div><h3>{h}</h3><p>{p}</p></div></div>)}</section></main>
    <footer className="wrap bar"><a href="/#pricing">Compare plans</a><a href="/students">Students</a><a href="/parents">Parents</a><a href="/tutors">Tutors</a></footer></>;
}
