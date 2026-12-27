import { NextRequest } from "next/server";
import { getOrg } from "@/lib/billing";
import { getSession,isEditor } from "@/lib/auth";
import { buyerFor,learnerFor,learnerSession,roster } from "@/lib/roster";
import { sameSite } from "@/lib/customer";
import { scoreHistory,changeScore,ScoreError,type ScoreAccess } from "@/lib/official-scores";

const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
async function access(req:NextRequest):Promise<ScoreAccess|null>{
  const session=await getSession();
  if(!session||isEditor(session))return null;
  const role=await buyerFor(session),id=req.nextUrl.searchParams.get("learner");
  if(role==="parent"){
    if(!id)return null;
    const pupil=(await roster(session.org)).learners.find(l=>l.id===id&&!l.revoked);
    if(!pupil)return null;
    const subject=learnerSession(session.org,id);
    if(!await learnerFor(subject))return null;
    return {subject,role:"parent",canShare:true};
  }
  if(role!=="student"||id)return null;
  let canShare=false;
  if(session.source==="sponsored"){
    if(!await learnerFor(session))return null;
    const org=await getOrg(session.org);
    canShare=!!org&&await buyerFor({...session,user:org.email,source:"billing",role:"owner"})==="parent";
  }
  return {subject:session,role:"student",canShare};
}
export async function GET(req:NextRequest){
  try{
    const user=await access(req);
    if(!user)return json({error:"Score history is unavailable for this account."},403);
    return json({scores:await scoreHistory(user),role:user.role,canShare:user.canShare});
  }catch{
    console.error("Official score history could not be loaded");
    return json({error:"Could not load score history. Try again."},503);
  }
}
export async function POST(req:NextRequest){
  if(!sameSite(req))return json({error:"Sign in again to save."},403);
  try{
    const user=await access(req);
    if(!user)return json({error:"Score history is unavailable for this account."},403);
    return json({scores:await changeScore(user,await req.json().catch(()=>null))});
  }catch(e){
    if(e instanceof ScoreError)return json({error:e.message},400);
    console.error("Official score history could not be saved");
    return json({error:"Could not save your score. Try again."},503);
  }
}
