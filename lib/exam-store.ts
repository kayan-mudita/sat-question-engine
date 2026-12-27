import { store,updateJSON } from "./atomic-store";
import { advance,ExamError,type Exam } from "./exam";
export async function current(key:string){
  const exam=await store("student-exams").get(key,{type:"json"}) as Exam|null;
  if(exam&&exam.stage!=="complete"&&exam.deadline<=Date.now()){
    return updateJSON<Exam>("student-exams",key,()=>{throw new ExamError("Test unavailable.")},v=>advance(v,Date.now()));
  }
  return exam;
}

// Serialize starts for one learner, including starts from different tabs.
// A bounded lease recovers from an interrupted request.
export async function startOnce<T>(prefix:string,create:()=>Promise<T>){
  const owner=crypto.randomUUID();
  const key=prefix+"start";
  for(let i=0;i<40;i++){
    const lock=await updateJSON("exam-starts",key,()=>({owner:"",until:0}),
      v=>v.until>Date.now()?v:{owner,until:Date.now()+45000});
    if(lock.owner===owner){
      try{return await create();}
      finally{await updateJSON("exam-starts",key,()=>lock,v=>v.owner===owner?{owner:"",until:0}:v);}
    }
    await new Promise(resolve=>setTimeout(resolve,80));
  }
  throw new ExamError("Another practice session is starting. Please retry shortly.");
}
