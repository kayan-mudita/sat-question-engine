import { reasons, type Reason } from "./reflection";
import { estimateAbility } from "./ability";
import { randomUUID } from "node:crypto";
import { answerMatches } from "./attempts";
import { distribution, tiers } from "./difficulty";
import { allocateCounts } from "./generation-plan";
import type { Item, Tier } from "./specpack";
import { listSpecPacks } from "./specpack";

export type Section="Reading and Writing"|"Math";
export type Route="Mixed"|"Higher"|"Lower";
export type ResponseState={answer:string;marked:boolean;removed:string[];note:string;highlight:string;reason?:Reason};
export type Module={section:Section;number:number;route:Route;questions:Item[];pretest:number[];responses:ResponseState[];seconds:number};
type Panel={first:Module;Higher:Module;Lower:Module};
export type Exam={flexible?:boolean;id:string;title:string;created:number;ended?:number;deadline:number;
  mode:"full"|"drill"|"check";stage:"testing"|"break"|"complete";modules:Module[];panels?:Panel[];nextCheck?:Module;version:number;demo:boolean};
export class ExamError extends Error {}
export const RW="Reading and Writing", MATH="Math";
export const domains={
  [RW]:["Craft and Structure","Information and Ideas","Standard English Conventions","Expression of Ideas"],
  [MATH]:["Algebra","Advanced Math","Problem-Solving and Data Analysis","Geometry and Trigonometry"],
};
// Practice targets include two hidden, unscored questions in each full module.
// These counts and routing parameters are Setwise design choices.
export const targets={
  [RW]:{Mixed:[7,13,7],Higher:[4,11,12],Lower:[12,11,4]},
  [MATH]:{Mixed:[6,10,6],Higher:[3,9,10],Lower:[10,9,3]}
};
function shuffle<T>(values:T[]){
  const result=values.slice();
  for(let i=result.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[result[i],result[j]]=[result[j],result[i]];}
  return result;
}
function moduleFor(questions:Item[], section:Section,route:Route,number:number,seconds:number,pretest:number[]=[]):Module{
  return {section,route,number,questions,seconds,pretest,responses:questions.map(()=>({answer:"",marked:false,removed:[],note:"",highlight:""}))};
}
const bySkill=new Map<string,string>();
export function domain(q:Item){
  if(!bySkill.size)for(const sp of listSpecPacks())bySkill.set(sp.id,sp.domain);
  return bySkill.get(q.subsection_id!)||"";
}
function selectModule(pool:Item[],section:Section,route:Route,seen:Set<string>):Module|null{
  const math=section===MATH, first=route==="Mixed";
  const order=domains[section];
  const perDomain=math?[7,7,3,3]:[7,7,6,5];
  if(!math&&!first){perDomain[1]--;perDomain[2]++;}
  // Extra slots rotate so the scored totals remain 14/14/6/6 and 14/13/13/10.
  const pilotDomains=first?[0,2]:[1,3];
  const remaining=perDomain.map((n,i)=>n+Number(pilotDomains.includes(i)));
  const needed=targets[section][route].slice();
  let spr=math?(first?5:6):0;
  const chosen:Item[]=[];
  const candidates=preferFresh(pool,seen).map(q=>({q,d:order.indexOf(domain(q)),t:tiers.indexOf(q.tier)})).filter(c=>c.d>=0);
  // Prefer scarce domain/tier combinations. Bounded attempts allow different
  // assignments without ever silently relaxing the final blueprint.
  while(remaining.some(n=>n>0)){
    const left=needed.reduce((a,b)=>a+b,0);
    const feasible=candidates.filter(({q,d,t})=>remaining[d]&&needed[t]&&(q.format==="SPR"?spr>0:left>spr));
    if(!feasible.length)return null;
    const availability=remaining.map((_,d)=>feasible.filter(c=>c.d===d).length);
    const counts=needed.map((_,t)=>feasible.filter(c=>c.t===t).length);
    const priority=(c:typeof feasible[number])=>remaining[c.d]/availability[c.d]+needed[c.t]/counts[c.t];
    const pick=feasible.reduce((a,b)=>priority(b)>priority(a)?b:a);
    chosen.push(pick.q);remaining[pick.d]--;needed[pick.t]--;
    if(pick.q.format==="SPR")spr--;
    candidates.splice(candidates.indexOf(pick),1);
  }
  chosen.sort((a,b)=>(math?0:order.indexOf(domain(a))-order.indexOf(domain(b)))||tiers.indexOf(a.tier)-tiers.indexOf(b.tier));
  const pilots:number[]=[];
  // Exactly five scored SPR questions in each Math module.
  for(const d of pilotDomains){
    const eligible=shuffle(chosen.map((q,i)=>({q,i})).filter(({q})=>domain(q)===order[d]));
    const pick=eligible.find(({q})=>q.format===(math&&!first&&d===1?"SPR":"MC"));
    if(!pick)return null;
    pilots.push(pick.i);
  }
  return moduleFor(chosen,section,route,first?1:2,math?2100:1920,pilots);
}
function preferFresh(items:Item[],seen:Set<string>){
  return shuffle(items).sort((a,b)=>Number(seen.has(a.item_id))-Number(seen.has(b.item_id)));
}
function panel(pool:Item[],section:Section,seen:Set<string>):Panel{
  const candidates=pool.filter(q=>domains[section].includes(domain(q)));
  const size=section===MATH?22:27;
  if(candidates.length>=size*2)for(let attempt=0;attempt<40;attempt++){
    const first=selectModule(candidates,section,"Mixed",seen);
    if(!first)continue;
    const rest=candidates.filter(q=>!first.questions.includes(q));
    const Higher=selectModule(rest,section,"Higher",seen),Lower=selectModule(rest,section,"Lower",seen);
    if(Higher&&Lower)return {first,Higher,Lower};
  }
  throw new ExamError("There aren’t enough distinct "+section+" questions across all domains, formats and difficulty levels. Try a topic drill.");
}
export type Settings={mode:"full"|"drill"|"check";skill?:string;tier?:Tier|"Mixed";count?:number;};
export function createExam(pool:Item[],params:Settings,demo=false,now=Date.now(),seen=new Set<string>()):Exam{
  const base={id:randomUUID(),created:now,stage:"testing" as const,version:0,demo};
  if(params?.mode==="check"){
    const [reading,math]=([RW,MATH] as const).map(section=>{
      const items=preferFresh(pool,seen);
      const selected=domains[section].map(d=>{
        const q=items.find(q=>domain(q)===d);
        if(!q)throw new ExamError("The starting check needs all eight domains. Choose a topic drill instead.");
        return q;
      });
      return moduleFor(selected,section,"Mixed",1,section===RW?284:382);
    });
    return {...base,title:"Starting check",mode:"check",deadline:now+reading.seconds*1000,
      modules:[reading],nextCheck:math};
  }
  if(params?.mode==="full"){
    const panels=[panel(pool,RW,seen),panel(pool,MATH,seen)];
    return {...base,title:"Full-length SAT practice",mode:"full",panels,
      deadline:now+1920000,modules:[panels[0].first]};
  }
  const spec=listSpecPacks().find(s=>s.id===params?.skill);
  const n=params?.count??0;
  if(params?.mode!=="drill"||!spec||!Number.isInteger(n)||n<1||n>30)throw new ExamError("Choose a topic and 1–30 questions.");
  const available=preferFresh(pool.filter(q=>q.subsection_id===spec.id&&(!params.tier||params.tier==="Mixed"||params.tier===q.tier)),seen);
  if(available.length<n)throw new ExamError("Only "+available.length+" questions fit those settings. Adjust the count or difficulty.");
  const mix=allocateCounts(n,[25,50,25]);
  const items=tiers.flatMap((tier,i)=>available.filter(q=>!seen.has(q.item_id)&&q.tier===tier).slice(0,mix[i]));
  items.push(...available.filter(q=>!items.includes(q)).slice(0,n-items.length));
  const seconds=Math.round(n*(spec.test===MATH?2100/22:1920/27));
  return {...base,title:spec.subsection,mode:"drill",deadline:now+seconds*1000,
    modules:[moduleFor(shuffle(items),spec.test as Section,"Mixed",1,seconds)]};
}
export function grade(m:Module){
  return m.questions.map((q,i)=>({question:q,response:m.responses[i],scored:!m.pretest.includes(i),
    correct:answerMatches(q.format,q.key,q.spr_accepted_forms,m.responses[i].answer)}));
}
export function routeFor(m:Module):"Higher"|"Lower"{
  if(m.number!==1)throw new ExamError("Only the first module determines routing.");
  // Zero is the center of our practice scale, not a published SAT cut score.
  return estimateAbility(grade(m))>=0?"Higher":"Lower";
}
export function advance(exam:Exam,now:number){
  while(exam.stage!=="complete"&&now>=exam.deadline){
    const number=exam.modules.length;
    if(exam.mode==="check"&&exam.nextCheck){
      exam.modules.push(exam.nextCheck);
      exam.deadline+=exam.nextCheck.seconds*1000;
      delete exam.nextCheck;
    }else if(exam.mode!=="full"||number===4){
      exam.stage="complete";exam.ended=exam.deadline;delete exam.panels;
    }else if(number===2&&exam.stage!=="break"){
      exam.stage="break";exam.deadline+=600000;
    }else{
      const next=number===2?exam.panels![1].first:exam.panels![number===1?0:1][routeFor(exam.modules[number-1])];
      exam.stage="testing";exam.modules.push(next);exam.deadline+=next.seconds*1000;
    }
    exam.version++;
  }
  return exam;
}
export function editExam(exam:Exam,action:any,now=Date.now()){
  if(action.reason!==undefined){
    const m=exam.modules[action.module-1];
    if(exam.stage!=="complete"||!Number.isInteger(action.module)||!m||!Number.isInteger(action.index)||
      !m.responses[action.index]||m.pretest.includes(action.index)||typeof action.reason!=="string"||
      !Object.hasOwn(reasons,action.reason))throw new ExamError("Invalid reflection.");
    m.responses[action.index].reason=action.reason as Reason;
    exam.version++;
    return exam;
  }
  advance(exam,now);
  if(exam.stage==="break"&&exam.flexible&&action.resume===true&&action.module===exam.modules.length&&action.version===exam.version){
    exam.deadline=now;return advance(exam,now);
  }
  if(exam.stage!=="testing"||action.module!==exam.modules.length||action.version!==exam.version)return exam;
  const m=exam.modules[exam.modules.length-1];
  if(action.finish===true){
    if(exam.mode==="full"&&!exam.flexible)throw new ExamError("Full modules use the entire time.");
    exam.deadline=now;return advance(exam,now);
  }
  const i=action.index,r=action.response;
  if(!Number.isInteger(i)||!m.questions[i]||typeof r?.answer!=="string"||typeof r.note!=="string"||r.note.length>1500||
     typeof r.highlight!=="string"||r.highlight.length>1500||typeof r.marked!=="boolean"||!Array.isArray(r.removed)||r.removed.length>4||
     r.removed.some((v:string)=>!["A","B","C","D"].includes(v))||
     !(m.questions[i].format==="MC"?/^[ABCD]?$/:/^-?[0-9./]{0,5}$/).test(r.answer))throw new ExamError("Invalid response.");
  m.responses[i]={answer:r.answer,removed:r.removed,marked:r.marked,note:r.note,highlight:r.highlight};
  exam.version++;return exam;
}
function result(m:Module){
  const questions=grade(m).map(r=>{
    const {qa,...question}=r.question;
    return {...r,question};
  }),scored=questions.filter(q=>q.scored);
  return {section:m.section,number:m.number,route:m.route,counts:distribution(m.questions),
    correct:scored.filter(q=>q.correct).length,total:scored.length,questions};
}
export function publicExam(exam:Exam,now=Date.now()){
  const {id,title,deadline,stage,mode,version,demo}=exam;
  const current=exam.modules[exam.modules.length-1];
  return {id,title,deadline,stage,mode,version,demo,flexible:!!exam.flexible,now,module:exam.modules.length,
    active:stage==="testing"?{section:current.section,number:current.number,responses:current.responses,
      questions:current.questions.map(({stem,options,figure,optionFigures,format,passage,attribution})=>({stem,options,figure,optionFigures,format,passage,attribution}))}:undefined,
    results:stage==="complete"?exam.modules.map(result):undefined};
}
export type PublicExam=ReturnType<typeof publicExam>;
export function summary(exam:Exam){
  const grades=exam.modules.flatMap(grade).filter(g=>g.scored);
  return {id:exam.id,mode:exam.mode,title:exam.title,created:exam.created,ended:exam.ended,complete:exam.stage==="complete",demo:exam.demo,
    total:exam.stage==="complete"?grades.length:undefined,correct:exam.stage==="complete"?grades.filter(q=>q.correct).length:undefined};
}
