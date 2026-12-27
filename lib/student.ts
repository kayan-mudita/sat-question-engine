import { buyerFor } from "./roster";
import { isEditor, getSession } from "./auth";
import { readCatalog } from "./catalog";
import { sampleQuestions } from "./practice-samples";
export function demoEnabled(){return process.env.NODE_ENV==="development"&&process.env.LOCAL_PRACTICE==="1";}
export async function studentSession(){
  const session=await getSession();
  return session&&!isEditor(session)&&await buyerFor(session)==="student"?session:null;
}
export async function pool(demo:boolean){
  if(demo&&demoEnabled())return sampleQuestions();
  return (await readCatalog())?.items??[];
}
