import { questionText } from "@/lib/catalog";
import { current,startOnce } from "@/lib/exam-store";
import { learnerFor } from "@/lib/roster";
import { createJSON } from "@/lib/atomic-store";
import { reservedItems,progress } from "@/lib/learning";
import { NextRequest } from "next/server";
import { profileKey,sameSite } from "@/lib/customer";
import { store,updateJSON } from "@/lib/atomic-store";
import { demoEnabled, pool, studentSession } from "@/lib/student";
import { advance,createExam,editExam,ExamError,publicExam,summary,type Exam } from "@/lib/exam";
import { validId } from "@/lib/item-validation";
import { distribution } from "@/lib/difficulty";
import { listSpecPacks, type Item } from "@/lib/specpack";
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
const error=(message:string,status:number)=>json({error:message},status);
function inventory(items:Item[]){
  return listSpecPacks().map(s=>{
    const selection=items.filter(q=>q.subsection_id===s.id);
    return {...s,count:selection.length,counts:distribution(selection)};
  }).filter(s=>s.count);
}
export async function GET(req:NextRequest){
  const s=await studentSession();
  if(!s)return error("Sign in as a student.",401);
  const prefix=profileKey(s)+"/",id=req.nextUrl.searchParams.get("id");
  if(id){
    const exam=validId(id)&&await current(prefix+id);
    return exam?json(publicExam(exam)):error("Test not found.",404);
  }
  const attempts=await historyFor(prefix);
  const history=attempts.map(summary).sort((a,b)=>b.created-a.created);
  const catalog=await pool(false), samples=demoEnabled()?await pool(true):[];
  const learner=await learnerFor(s);
  const assigned=learner?.lessons.filter(l=>!attempts.some(a=>a.id===l.id)).map(l=>({
    id:l.id,title:l.title,mode:l.params.mode,count:l.params.count,demo:l.demo,
  }))||[];
  return json({assigned,history,catalog:inventory(catalog),samples:inventory(samples),
    published:progress(attempts.filter(e=>!e.demo),catalog),
    local:progress(attempts.filter(e=>e.demo),samples)});
}
async function historyFor(prefix:string){
  const {blobs}=await store("student-exams").list({prefix});
  const history:Exam[]=[];
  for(const {key} of blobs){
    if(!key.startsWith(prefix))continue;
    const exam=await current(key);
    if(exam)history.push(exam);
  }
  return history;
}
export async function POST(req:NextRequest){
  const s=await studentSession();
  if(!s||!sameSite(req))return error("Sign in as a student.",401);
  const action=await req.json().catch(()=>null);
  const prefix=profileKey(s)+"/";
  try{
    if(action?.id!=null){
      if(!validId(action.id))return error("Invalid test.",400);
      const exam=await updateJSON<Exam>("student-exams",prefix+action.id,()=>{throw new ExamError("Test not found.")},old=>editExam(old,action));
      return json(publicExam(exam));
    }
    return await startOnce(prefix,async()=>{
      const lesson=action?.lesson?(await learnerFor(s))?.lessons.find(l=>l.id===action.lesson):undefined;
      if(action?.lesson&&(!lesson||lesson.demo&&!demoEnabled()))return error("Assignment unavailable.",404);
      if(lesson&&await current(prefix+lesson.id))return json({id:lesson.id});
      const demo=lesson?lesson.demo:demoEnabled()&&action?.demo===true;
      const past=(await historyFor(prefix)).filter(e=>e.demo===demo).flatMap(reservedItems);
      const ids=new Set(past.map(q=>q.item_id)),texts=new Set(past.map(questionText));
      const fresh=(await pool(demo)).filter(q=>!ids.has(q.item_id)&&!texts.has(questionText(q)));
      let exam:Exam;
      try{exam=createExam(fresh,lesson?.params??action,demo);}
      catch(e){if(e instanceof ExamError&&past.length)throw new ExamError("Fresh inventory is limited. "+e.message);throw e;}
      if(exam.mode==="full")exam.flexible=action.flexible===true;
      if(lesson)exam.id=lesson.id;
      await createJSON("student-exams",prefix+exam.id,exam);
      return json({id:exam.id});
    });
  }catch(e){
    if(e instanceof ExamError)return error(e.message,422);
    console.error("Student test storage unavailable");
    return error("Couldn’t save. Check your connection and retry.",503);
  }
}
