import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getOrg } from "./billing";
import { store, updateJSON } from "./atomic-store";
import type { Session } from "./session-config";
import type { Settings } from "./exam";
import type { Buyer } from "./plans";
export type Lesson={id:string;title:string;params:Settings;demo:boolean;created:number};
export type SponsorSetup={role:"parent"|"tutor";practice?:string;focus?:string;date?:string;target?:number;lessonDate?:string};
type Learner={setup?:SponsorSetup;name:string;id:string;token?:string;expiry?:number;revoked?:boolean;lessons:Lesson[]};
type Roster={setup?:SponsorSetup;learners:Learner[]};
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
export class RosterError extends Error {}
export async function buyerFor(s:Session):Promise<Buyer>{
  if(s.source!=="billing"||s.role!=="owner")return "student";
  const c=await store("customers").get(hash(s.user),{type:"json"}) as {org?:string;buyer?:Buyer}|null;
  return c?.org===s.org&&(c.buyer==="parent"||c.buyer==="tutor")?c.buyer:"student";
}
export async function roster(org:string):Promise<Roster>{
  return await store("rosters").get(org,{type:"json"})??{learners:[]};
}
export async function capacity(s:Session){
  const role=await buyerFor(s);
  const org=await getOrg(s.org);
  if(!org?.active||org.email!==s.user||role==="student")return 0;
  return role==="parent"?1:org.plan==="studio"?30:org.plan==="pro"?10:0;
}
export async function learnerFor(s:Session){
  if(s.source!=="sponsored"||s.role!=="member")return;
  const org=await getOrg(s.org);
  if(!org?.active)return;
  const owner:Session={org:s.org,user:org.email,role:"owner",limit:1,source:"billing"};
  const cap=await capacity(owner);
  return (await roster(s.org)).learners.filter(l=>!l.revoked).slice(0,cap).find(l=>l.id===s.user);
}
export const learnerSession=(org:string,user:string):Session=>({org,user,role:"member",source:"sponsored",limit:1});
export async function redeem(code:string){
  const [org,id,secret,extra]=code.split(".");
  if(extra!==undefined||!/^[a-zA-Z0-9_-]{1,100}$/.test(org)||!id||!secret)return null;
  const s=learnerSession(org,id);
  if(!await learnerFor(s))return null;
  await updateJSON<Roster>("rosters",org,()=>({learners:[]}),r=>{
    const l=r.learners.find(v=>v.id===id&&!v.revoked);
    if(!l||l.token!==hash(secret)||!l.expiry||l.expiry<=Date.now())throw new RosterError("Expired invitation.");
    delete l.token;delete l.expiry;
    return r;
  });
  return s;
}
export async function changeRoster(s:Session,action:"add"|"reissue"|"revoke"|"assign",id:string,name:string,lesson?:Lesson,setup?:SponsorSetup){
  const cap=await capacity(s);
  if(!cap)throw new RosterError("A sponsor plan is required.");
  const secret=randomBytes(24).toString("base64url");
  const who=action==="add"?randomUUID():id;
  await updateJSON<Roster>("rosters",s.org,()=>({learners:[]}),r=>{
    const active=r.learners.filter(l=>!l.revoked);
    if(action==="add"){
      if(active.length>=cap)throw new RosterError("All learner places are in use.");
      if(typeof name!=="string"||!name.trim()||name.length>50)throw new RosterError("Enter a first name or nickname.");
      if(setup){
        if(r.setup||active.length)throw new RosterError("You already have a workspace. Open the dashboard.");
        r.setup=setup;
      }
      r.learners.push({name:name.trim(),id:who,lessons:lesson?[lesson]:[],setup});
    }
    const l=r.learners.find(v=>v.id===who&&!v.revoked);
    if(!l)throw new RosterError("Learner unavailable.");
    if(action==="revoke")l.revoked=true;
    else if(action==="assign"&&lesson)l.lessons.unshift(lesson);
    else if(action==="add"||action==="reissue"){
      l.token=hash(secret);l.expiry=Date.now()+7*86400000;
    }else throw new RosterError("Unknown action.");
    return r;
  });
  return {id:who,code:action==="add"||action==="reissue"?[s.org,who,secret].join("."):undefined};
}
