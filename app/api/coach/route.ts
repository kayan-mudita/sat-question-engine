import { validDate } from "@/lib/training";
import type { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { buyerFor,capacity,changeRoster,learnerSession,roster,RosterError } from "@/lib/roster";
import { profileKey,sameSite } from "@/lib/customer";
import { demoEnabled,pool } from "@/lib/student";
import { current } from "@/lib/exam-store";
import { createExam,ExamError,grade,type Exam } from "@/lib/exam";
import { tiers } from "@/lib/difficulty";
import { listSpecPacks } from "@/lib/specpack";
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
async function sponsor(){
  const s=await getSession();
  return s&&await buyerFor(s)!=="student"?s:null;
}
function score(exam:Exam|null){
  if(!exam)return {state:"Assigned"};
  if(exam.stage!=="complete")return {state:"In progress"};
  const rows=exam.modules.flatMap(grade).filter(g=>g.scored);
  const skills=[...new Set(rows.map(g=>g.question.subsection_id!))].map(id=>{
    const r=rows.filter(g=>g.question.subsection_id===id);
    return {id,total:r.length,right:r.filter(g=>g.correct).length};
  }).sort((a,b)=>(b.total-b.right)-(a.total-a.right)||b.total-a.total);
  return {state:"Completed",total:rows.length,right:rows.filter(g=>g.correct).length,skills};
}
export async function GET(){
  const s=await sponsor();
  if(!s)return json({error:"Sponsor access required."},403);
  const skills=listSpecPacks();
  const inventory=async(demo:boolean)=>{
    const items=await pool(demo);
    return skills.map(skill=>({...skill,count:items.filter(q=>q.subsection_id===skill.id).length})).filter(r=>r.count);
  };
  const record=await roster(s.org);
  const learners=await Promise.all(record.learners.filter(l=>!l.revoked).map(async l=>{
    const prefix=profileKey(learnerSession(s.org,l.id))+"/";
    const lessons=await Promise.all(l.lessons.map(async a=>({
      id:a.id,title:a.title,created:a.created,demo:a.demo,...score(await current(prefix+a.id))
    })));
    return {name:l.name,id:l.id,setup:l.setup,joined:!l.token,lessons};
  }));
  return json({learners,setup:record.setup,limit:await capacity(s),catalog:await inventory(false),samples:demoEnabled()?await inventory(true):[]});
}
export async function POST(req:NextRequest){
  const s=await sponsor();
  if(!s||!sameSite(req))return json({error:"Sponsor access required."},403);
  const body=await req.json().catch(()=>null);
  if(!body||!["add","reissue","revoke","assign"].includes(body.action))return json({error:"Choose an action."},400);
  try{
    const setup=body.action==="add"&&body.setup;
    const role=await buyerFor(s);
    const fields=setup&&role!=="student"?{role,practice:role==="tutor"?setup.practice:undefined,focus:role==="tutor"?setup.focus:undefined,
      date:setup.date,target:setup.target,lessonDate:role==="tutor"?setup.lessonDate:undefined}:undefined;
    if(fields&&((fields.role==="tutor"&&(typeof fields.practice!=="string"||!fields.practice.trim()||fields.practice.length>80||!["Math","Reading and Writing","Both sections"].includes(fields.focus)))||
      (fields.target!==undefined&&(!Number.isInteger(fields.target)||fields.target<400||fields.target>1600||fields.target%10))||
      [fields.date,fields.lessonDate].some(d=>d!==undefined&&!validDate(d))))throw new RosterError("Check your name, dates and target score.");
    if(body.action==="assign"||(fields&&body.mode!=="none")){
      const demo=demoEnabled()&&body.demo===true;
      const params=body.mode==="drill"?{mode:body.mode,skill:body.skill,count:body.count,tier:body.tier}:{mode:body.mode};
      if(params.mode==="drill"&&params.tier!=="Mixed"&&!tiers.includes(params.tier))throw new RosterError("Choose a difficulty.");
      const preview=createExam(await pool(demo),params,demo);
      const title=preview.title+(params.mode==="drill"?" · "+params.count+" "+params.tier.toLowerCase():"");
      return json(await changeRoster(s,body.action,body.id,body.name,{id:preview.id,title,created:Date.now(),demo,params},fields));
    }
    return json(await changeRoster(s,body.action,body.id,body.name,undefined,fields));
  }catch(e){
    if(e instanceof RosterError||e instanceof ExamError)return json({error:e.message},422);
    throw e;
  }
}
