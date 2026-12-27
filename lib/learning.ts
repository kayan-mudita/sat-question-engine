import { domain, domains, grade, type Exam } from "./exam";
import { distribution } from "./difficulty";
import type { Item } from "./specpack";
import type { Reason } from "./reflection";

const day=86400000;
type Evidence={
  skill:string; total:number; right:number; last:number; due:number; delayed:number;
  missed:boolean; report:string; reason?:Reason; errors:number;
};
export type Progress=ReturnType<typeof progress>;
export function reservedItems(a:Exam){
  const all=[...a.modules];
  if(a.stage!=="complete"){
    if(a.nextCheck)all.push(a.nextCheck);
    for(const p of a.panels||[])all.push(p.first,p.Lower,p.Higher);
  }
  return all.flatMap(m=>m.questions);
}
export function exposures(attempts:Exam[]){
  return new Set(attempts.flatMap(a=>reservedItems(a).map(q=>q.item_id)));
}
// One observation per live item ID. A miss on an old item can reopen a
// skill, but solving an old item can never advance its review interval.
export function progress(attempts:Exam[],pool:Item[],now=Date.now()){
  const prior=new Set<string>(),skills=new Map<string,Evidence>();
  const done=attempts.filter(e=>e.stage==="complete").sort((a,b)=>a.ended!-b.ended!||a.created-b.created);
  for(const exam of done){
    const at=exam.ended!;
    const batches=new Map<string,{fresh:number;right:number;errors:number;reason?:Reason}>();
    for(const m of exam.modules)for(const r of grade(m)){
      const {item_id:id,subsection_id:skill}=r.question;
      const fresh=!prior.has(id);
      prior.add(id);
      if(!r.scored||!skill||(!fresh&&r.correct))continue;
      const b=batches.get(skill)??{fresh:0,right:0,errors:0};
      if(fresh){b.fresh++;b.right+=Number(r.correct);}
      if(!r.correct){b.errors++;if(r.response.reason)b.reason=r.response.reason;}
      batches.set(skill,b);
    }
    for(const [skill,b] of batches){
      const row=skills.get(skill)??{skill,total:0,right:0,last:0,due:0,delayed:0,missed:false,report:"",errors:0};
      row.total+=b.fresh;row.right+=b.right;row.errors+=b.errors;
      if(b.errors){
        row.delayed=0;row.missed=true;row.due=at+day;row.reason=b.reason;row.report=exam.id;
      }else if(!row.due||exam.created>=row.due){
        if(row.due)row.delayed++;
        row.due=at+[3,7,14][Math.min(row.delayed,2)]*day;
        row.missed=false;row.reason=undefined;row.report=exam.id;
      }
      row.last=at;
      skills.set(skill,row);
    }
  }
  const bySkill=new Map<string,Item[]>();
  for(const q of pool){
    const id=q.subsection_id!;
    if(!bySkill.has(id))bySkill.set(id,[]);
    bySkill.get(id)!.push(q);
  }
  const seen=exposures(attempts);
  const fresh=Object.fromEntries([...bySkill].map(([id,items])=>{
    const available=items.filter(q=>!seen.has(q.item_id));
    return [id,{count:available.length,tiers:distribution(available)}];
  }));
  const present=new Set(pool.map(domain));
  const rows=[...skills.values()].sort((a,b)=>Number(b.due<=now)-Number(a.due<=now)||
    Number(b.missed)-Number(a.missed)||a.due-b.due||a.skill.localeCompare(b.skill));
  const due=rows.filter(r=>r.due<=now);
  // Reserve one session in three for coverage. Within uncovered skills
  // prefer domains with the least first-attempt evidence.
  const volume=new Map<string,number>();
  for(const r of rows){
    const q=bySkill.get(r.skill)?.[0];
    if(q)volume.set(domain(q),(volume.get(domain(q))||0)+r.total);
  }
  const countFor=(id:string)=>volume.get(domain(bySkill.get(id)![0]))||0;
  const unexplored=[...bySkill.keys()].filter(id=>fresh[id].count&&!skills.has(id))
    .sort((a,b)=>countFor(a)-countFor(b)||a.localeCompare(b))[0];
  const exploreNow=!!unexplored&&done.length%3===2;
  const next=exploreNow?undefined:due.find(r=>fresh[r.skill]?.count);
  // A short first correction is useful immediately. Don't keep prescribing
  // the same skill until there has been time for independent retrieval.
  const last=done.at(-1);
  const repair=!exploreNow&&last?.mode==="check"&&rows.find(r=>r.missed&&r.report===last.id&&fresh[r.skill]?.count);

  const pick=next?.skill||(repair&&repair.skill)||unexplored||
    rows.filter(r=>fresh[r.skill]?.count).sort((a,b)=>a.last-b.last)[0]?.skill;
  const kind=next?"due":repair?"repair":unexplored?"explore":pick?"practice":"exhausted";
  return {rows,fresh,pick,kind,due:due.length,now,seen:seen.size,
    canCheck:Object.values(domains).flat().every(d=>present.has(d)),
    right:rows.reduce((s,r)=>s+r.right,0),total:rows.reduce((s,r)=>s+r.total,0),
    checked:rows.filter(r=>r.delayed>0).length,completed:done.length};
}
