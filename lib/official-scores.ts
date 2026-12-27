import { randomUUID } from "node:crypto";
import { store,updateJSON } from "./atomic-store";
import { validDate } from "./training";
import type { Session } from "./session-config";
import { profileKey } from "./customer";

export type OfficialScore = {
  id:string; source:"bluebook"|"sat"; date:string; reading:number; math:number;
  recordedBy:"student"|"parent"; shared:boolean; created:string; updated:string;
};
export class ScoreError extends Error {}
export type ScoreAccess={subject:Session; role:"student"|"parent"; canShare:boolean};
const db="official-scores";
const key=(access:ScoreAccess)=>profileKey(access.subject);
export function visibleScores(scores:OfficialScore[],role:ScoreAccess["role"]){
  return scores.filter(s=>role==="student"||s.shared).sort((a,b)=>b.date.localeCompare(a.date)||b.created.localeCompare(a.created));
}
export async function scoreHistory(access:ScoreAccess){
  return visibleScores(await store(db).get(key(access),{type:"json"})??[],access.role);
}
function validSection(value:unknown):value is number{
  return Number.isInteger(value)&&Number(value)>=200&&Number(value)<=800&&Number(value)%10===0;
}
export async function changeScore(access:ScoreAccess,body:any,now=new Date()){
  if(!body||!["save","delete"].includes(body.action))throw new ScoreError("Choose a score action.");
  if(body.action==="save"&&(!["bluebook","sat"].includes(body.source)||!validDate(body.date)||
    body.date>now.toISOString().slice(0,10)||!validSection(body.reading)||!validSection(body.math)||
    typeof body.shared!=="boolean"))throw new ScoreError("Enter a past or current test date and section scores from 200 to 800 in steps of 10.");
  if((body.id!==undefined&&(typeof body.id!=="string"||!body.id.trim()))||(body.action==="delete"&&typeof body.id!=="string"))throw new ScoreError("Choose an entry.");
  const stamp=now.toISOString();
  const id=typeof body.id==="string"?body.id:randomUUID();
  const result=await updateJSON<OfficialScore[]>(db,key(access),()=>[],scores=>{
    const existing=scores.find(s=>s.id===id);
    if((body.id&&!existing)||existing&&existing.recordedBy!==access.role)throw new ScoreError("You can only change entries you recorded.");
    if(body.action==="delete")return scores.filter(s=>s.id!==id);
    if(!existing&&scores.length>=300)throw new ScoreError("Your history is full. Remove an old entry to add another.");
    const shared=access.role==="parent"||access.canShare&&body.shared;
    const next:OfficialScore={id,source:body.source,date:body.date,reading:body.reading,math:body.math,
      recordedBy:access.role,shared,created:existing?.created??stamp,updated:stamp};
    return [next,...scores.filter(s=>s.id!==id)];
  });
  return visibleScores(result,access.role);
}
