import type { Skill } from "./browser";
import type { Profile } from "./customer";
import type { Progress } from "./learning";
import type { summary } from "./exam";

export type Training={since:string;days:number[];longDay:number|null};
export const weekdays=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const day=86400000;
export const calendarDay=(at:number)=>{
  const d=new Date(at);
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
};
export function validDate(s:unknown):s is string{
  return typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
}
const weekday=(n:unknown)=>Number.isInteger(n)&&Number(n)>=0&&Number(n)<7;
export function validTraining(t:Training,date?:string){
  return !!t&&validDate(date)&&validDate(t.since)&&date>t.since&&Array.isArray(t.days)&&t.days.length>0&&
    t.days.length<=7&&new Set(t.days).size===t.days.length&&t.days.every(weekday)&&(t.longDay===null||weekday(t.longDay));
}
export type Session={date:string;mode:"full"|"drill"|"review";title:string;skill?:string;done?:string;daysLeft:number};
export function schedule(profile:Profile,progress:Progress,history:ReturnType<typeof summary>[],today:string,skills:Skill[]){
  const {training:t,testDate}=profile;
  const sessions:Session[]=[];
  if(!t||!testDate||!validTraining(t,testDate)||!validDate(today))return sessions;
  const start=Date.parse(today),end=Date.parse(testDate);
  const done=history.filter(h=>h.complete);
  const completed=(h:typeof done[number])=>calendarDay(h.ended??h.created);
  const finished=new Map<string,typeof done[number]>();
  let previous=-Infinity;
  for(const h of done){
    const date=completed(h);
    if(!finished.has(date)||h.mode==="full")finished.set(date,h);
    if(h.mode==="full")previous=Math.max(previous,Date.parse(date));
  }
  const fresh=(id:string)=>progress.fresh[id]?.count>0;
  const needs=progress.rows.filter(r=>r.missed&&fresh(r.skill)).sort((a,b)=>b.errors-a.errors);
  // Alternate subjects for breadth. Bring misses back more often near the test.
  const stock=skills.filter(s=>fresh(s.id));
  const order=new Map(progress.rows.map((r,i)=>[r.skill,i]));
  const maths=stock.filter(s=>s.test==="Math"),reading=stock.filter(s=>s.test!=="Math");
  const byDue=(a:Skill,b:Skill)=>(order.get(a.id)??-1)-(order.get(b.id)??-1);
  maths.sort(byDue);reading.sort(byDue);
  const rotation=Array.from({length:Math.max(maths.length,reading.length)},(_,i)=>[maths[i],reading[i]]).flat().filter(Boolean);
  let drills=0,rotationIndex=0,repairIndex=0;
  const used=new Set<string>();
  const nextTopic=(left:number)=>{
    const priority=drills===0&&!progress.completed&&profile.goal==="drill"&&fresh(profile.skill)?profile.skill:
      drills===0&&progress.pick&&fresh(progress.pick)?progress.pick:undefined;
    const shouldRepair=left<=42?drills%3<2:drills%4===0;
    const repair=needs.length&&shouldRepair&&!priority?needs[repairIndex++%needs.length].skill:undefined;
    let id=priority||(repair&&!used.has(repair)?repair:undefined);
    for(let i=0;!id&&i<rotation.length;i++){
      const next=rotation[rotationIndex++%rotation.length];
      if(!used.has(next.id))id=next.id;
    }
    if(id)used.add(id);
    if(used.size>=rotation.length||used.size>=3)used.clear();
    drills++;
    return id;
  };
  // Midnights here represent calendar labels, so daylight saving never shifts a session.
  for(let at=start;at<end&&at<start+day*366;at+=day){
    const date=new Date(at).toISOString().slice(0,10),weekday=new Date(at).getUTCDay();
    const left=(end-at)/day,interval=left>42?28:left>14?14:7;
    const held=finished.get(date);
    if(date<t.since)continue;
    if(t.longDay===weekday&&left>2&&(at-previous>=interval*day||held?.mode==="full")){
      sessions.push({date,daysLeft:left,mode:"full",title:previous===-Infinity&&profile.goal==="full"?"Full diagnostic":"Full practice test",done:held?.mode==="full"?held.id:undefined});
      previous=at;
    }else if(t.days.includes(weekday)){
      const review=left<=2||!rotation.length;
      const skill=review||held?undefined:nextTopic(left);
      sessions.push({date,daysLeft:left,mode:review?"review":"drill",skill:review?undefined:skill,
        title:held?held.title:left<=2?"Light review and test-day prep":review?"Review past answers":needs.some(r=>r.skill===skill)?"Revisit a missed skill":"Targeted practice",done:held?.id});
    }
  }
  return sessions;
}
