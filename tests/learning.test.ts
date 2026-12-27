import { expect,it } from "vitest";
import { createExam,editExam,advance,publicExam,grade,summary,type Exam } from "../lib/exam";
import { progress,exposures } from "../lib/learning";
import { sampleQuestions } from "../lib/practice-samples";
const pool=sampleQuestions();
const day=86400000;
const skill="alg-linear-eq-one-var";
function finish(e:Exam,n:number,at:number){
  const m=e.modules.at(-1)!;
  m.questions.forEach((q,i)=>m.responses[i].answer=i<n?q.key:"");
  return editExam(e,{module:e.modules.length,version:e.version,finish:true},at);
}
it("checks both sections and saves reflection without changing the score",()=>{
  const e=createExam(pool,{mode:"check"},true,0);
  expect(e.deadline).toBe(284000);
  expect(publicExam(e).active?.section).toBe("Reading and Writing");
  expect(()=>editExam(e,{module:1,index:0,reason:"concept"})).toThrow();
  finish(e,3,5000);
  expect(publicExam(e).active?.section).toBe("Math");
  expect(e.deadline).toBe(387000);
  finish(e,3,9000);
  expect(summary(e)).toMatchObject({correct:6,total:8});
  expect(progress([e],pool).rows).toHaveLength(8);
  editExam(e,{module:1,index:3,reason:"concept"});
  expect(progress([e],pool,9500).kind).toBe("repair");
  expect(progress([e],pool).rows.some(r=>r.reason==="concept")).toBe(true);
  expect(summary(e).correct).toBe(6);
  expect(()=>createExam(pool.filter(q=>q.format==="SPR"),{mode:"check"})).toThrow();
  expect(advance(createExam(pool,{mode:"check"},false,0),666000).stage).toBe("complete");
});
it("excludes pilots, unfinished attempts, early successes and repeat answers from delayed progress",()=>{
  const full=createExam(pool,{mode:"full"},true,0);
  expect(progress([full],pool).total).toBe(0);
  advance(full,9000000);
  expect(progress([full],pool).total).toBe(90);
  const settings={mode:"drill" as const,skill,count:1};
  const one=finish(createExam(pool,settings,true,0),0,1000);
  const again=finish(createExam(one.modules[0].questions,settings,true,2*day),1,2*day+1000);
  const early=finish(createExam(pool,settings,true,2000,exposures([one])),1,3000);
  expect(progress([one,early,again],pool,3*day)).toMatchObject({total:2,right:1,checked:0,kind:"due"});
  const fresh=finish(createExam(pool,settings,true,4*day,exposures([one,early])),1,4*day+1000);
  expect(progress([fresh,one,early,again],pool,5*day)).toMatchObject({total:3,right:2,checked:1});
  const missed=finish(createExam(pool,settings,true,6*day),0,6*day+1000);
  expect(progress([one,fresh,missed],pool,8*day)).toMatchObject({checked:0,kind:"due"});
});
it("deduplicates evidence even after exhausting a topic",()=>{
  const subset=pool.filter(q=>q.subsection_id===skill);
  const e=finish(createExam(subset,{mode:"drill",skill,count:15},true,0),15,100);
  const p=progress([e],subset,9*day);
  expect(p.kind).toBe("exhausted");expect(p.fresh[skill].count).toBe(0);
  expect(p.pick).toBeUndefined();
});
it.each([[2,1],[3,2],[5,3]])("simulates 90 days, practicing every %i days with pattern %i", (gap,ability)=>{
  const attempts:Exam[]=[];
  const visited=new Set<string>();
  for(let d=0;d<90;d+=gap){
    const now=d*day;
    const p=progress(attempts,pool,now);
    const seen=exposures(attempts);
    const e=createExam(pool,d?{mode:"drill",skill:p.pick,count:Math.min(3,p.fresh[p.pick!].count)}:{mode:"check"},true,now,seen);
    for(const j of (d?[0]:[0,1])){
      const m=e.modules[j];
      for(const q of m.questions){expect(seen.has(q.item_id)).toBe(false);visited.add(q.subsection_id!);}
      finish(e,(d/gap)%4===1?m.questions.length:ability,now+10000*(j+1));
    }
    attempts.push(JSON.parse(JSON.stringify(e)));
    const after=progress(attempts,pool,now+60000);
    const grades=attempts.flatMap(a=>a.modules.flatMap(grade));
    expect(after.total).toBe(grades.length);
    expect(after.right).toBe(grades.filter(r=>r.correct).length);
    expect(after.completed).toBe(attempts.length);
  }
  expect(visited.size).toBeGreaterThanOrEqual(8+Math.floor((attempts.length-1)/3));
  expect(progress(attempts,pool,90*day)).toEqual(progress([...attempts].reverse(),pool,90*day));
});
it("supplies a teaching move and independent check for every published skill",async()=>{
  const {teaching}=await import("../lib/teaching");
  expect(Object.keys(teaching).sort()).toEqual([...new Set(pool.map(q=>q.subsection_id))].sort());
  for(const pair of Object.values(teaching))expect(pair.every(text=>text.length>20)).toBe(true);
});
