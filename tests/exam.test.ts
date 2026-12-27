import {estimateAbility} from "../lib/ability";
import {expect,it} from "vitest";
import { createExam,advance,routeFor,editExam,publicExam,grade,summary,targets,type Module } from "../lib/exam";
import { sampleQuestions } from "../lib/practice-samples";
import { difficulty,distribution } from "../lib/difficulty";
import { listSpecPacks,loadSpecPack } from "../lib/specpack";
import { setPlan,row } from "../lib/build-set";
import { answerMatches } from "../lib/attempts";
import { validateItem } from "../lib/item-validation";
const pool=sampleQuestions();
function answer(m:Module,n:number){
  for(const [i,q] of m.questions.entries())m.responses[i].answer=m.pretest.includes(i)||n-->0?q.key:"";
}
it("validates all sample exercises and all skill rubric boundaries",()=>{
  for(const q of pool)expect(validateItem(q)).toEqual([]);
  for(const skill of listSpecPacks()){
    const sp=loadSpecPack(skill.id)!;
    for(let i=0;i<=sp.difficulty.score_to_tier.max_possible;i++){
      const scores=Object.fromEntries(sp.difficulty.levers.map((l,j)=>[l.name,Math.min(2,Math.max(i-j*2,0))]));
      expect(difficulty(sp,scores)?.tier).toBe(i<=sp.difficulty.score_to_tier.easy_max?"Easy":i<=sp.difficulty.score_to_tier.medium_max?"Medium":"Hard");
    }
    expect(difficulty(sp,{})).toBeNull();
  }
});
it("preserves difficulty across mixed single-item rows",()=>{
  const slots=setPlan(Array.from({length:10},()=>row("alg-linear-functions",1)),{mc:70,easy:20,hard:20});
  expect(distribution(slots.map(s=>({tier:s.constraints.tiers[0]})))).toEqual([2,6,2]);
  expect(slots.filter(s=>s.constraints.formats[0]==="MC")).toHaveLength(7);
});
it("checks decimal and equivalent fractional entries, rejects blank answers",()=>{
  expect(answerMatches("SPR","1/2",undefined,".5")).toBe(true);
  expect(answerMatches("SPR","1/2",undefined,"2/4")).toBe(true);
  expect(answerMatches("SPR","2","2,","")).toBe(false);
  for(const g of [".6666",".6667"])expect(answerMatches("SPR","2/3",undefined,g)).toBe(true);
  for(const g of [".667","0.66","1/0"])expect(answerMatches("SPR","2/3",undefined,g)).toBe(false);
  expect(answerMatches("SPR","-10/3",undefined,"-3.333")).toBe(true);
});
it("assembles multiple distinct tests, routes both sections independently and counts only the 90 scored items",()=>{
  const samples=new Set();
  for(let trial=0;trial<20;trial++){
    const e=createExam(pool,{mode:"full"},true,0);
    samples.add(e.modules[0].questions.map(q=>q.item_id).join());
    const rwHigh=!!(trial%2),mathHigh=!!(trial%4>=2);
    expect(e.deadline).toBe(1920000);
    expect(JSON.stringify(publicExam(e))).not.toMatch(/"key"|"rationale"|"pretest"|"panels"|"tier"/);
    answer(e.modules[0],rwHigh?23:6);
    advance(e,1920000);
    expect(e.modules[1].route).toBe(rwHigh?"Higher":"Lower");
    answer(e.modules[1],25);
    advance(e,3840000);expect(e.stage).toBe("break");expect(publicExam(e).active).toBeUndefined();
    advance(e,4439999);expect(e.stage).toBe("break");
    advance(e,4440000);expect(e.modules[2].route).toBe("Mixed");
    answer(e.modules[2],mathHigh?18:5);
    advance(e,6540000);expect(e.modules[3].route).toBe(mathHigh?"Higher":"Lower");
    answer(e.modules[3],20);
    advance(e,8640000);expect(e.stage).toBe("complete");
    expect(summary(e).total).toBe(90);expect(summary(e).correct).toBe(56+17*Number(rwHigh)+13*Number(mathHigh));
    expect(new Set(e.modules.flatMap(m=>m.questions.map(q=>q.item_id))).size).toBe(98);
    const totals=new Map<string,number>();
    for(const m of e.modules){
      grade(m).filter(r=>r.scored).forEach(r=>{
        const domain=loadSpecPack(r.question.subsection_id!)!.meta.domain;
        totals.set(domain,(totals.get(domain)??0)+1);
      });
      expect(distribution(m.questions)).toEqual(targets[m.section][m.route]);
      expect(m.pretest.length).toBe(2);
      expect(grade(m).filter(g=>g.scored&&g.question.format==="SPR").length).toBe(m.section==="Math"?5:0);
      expect(new Set(m.questions.map(q=>loadSpecPack(q.subsection_id!)?.meta.domain)).size).toBe(4);
    }
    expect(Object.fromEntries(totals)).toEqual({
      "Craft and Structure":14,"Information and Ideas":13,"Standard English Conventions":13,"Expression of Ideas":10,
      "Algebra":14,"Advanced Math":14,"Problem-Solving and Data Analysis":6,"Geometry and Trigonometry":6,
    });
  }
  expect(samples.size).toBe(20);
},30000);
it("does not leak previous modules or accept edits after timeout, and rejects skipping the timer",()=>{
  const e=createExam(pool,{mode:"full"},true,0);
  const edit={module:1,version:0,index:0,response:{answer:"A",marked:false,note:"",removed:[],highlight:""}};
  expect(()=>editExam(e,{...edit,finish:true},1)).toThrow();
  editExam(e,edit,1920000);expect(e.modules[0].responses[0].answer).toBe("");
  expect(e.modules[1].route).toBe("Lower");advance(e,9000000);expect(summary(e).correct).toBe(0);
  answer(e.modules[0],25);expect(routeFor(e.modules[0])).toBe("Higher");
  expect(routeFor(e.modules[2])).toBe("Lower");
});
it("allows early drill submission and enforces available supply",()=>{
  const settings={mode:"drill" as const,skill:"geo-circles",tier:"Hard" as const,count:5};
  const e=createExam(pool,settings,true,0);
  expect(distribution(e.modules[0].questions)).toEqual([0,0,5]);
  answer(e.modules[0],4);editExam(e,{finish:true,module:1,version:0},100);
  expect(summary(e).correct).toBe(4);
  expect(()=>createExam(pool,{...settings,count:6})).toThrow();
  expect(()=>createExam([],{mode:"full"})).toThrow();
});
it("routes two identical raw scores on the same first module differently and ignores pilots",()=>{
  const e=createExam(pool,{mode:"full"},true,0);
  const m=e.modules[0];
  m.pretest=["Easy","Hard"].map(t=>m.questions.findIndex(q=>q.tier===t));
  for(const harder of [false,true]){
    const left={Easy:harder?1:5,Medium:8,Hard:harder?5:1};
    m.questions.forEach((q,i)=>{
      m.responses[i].answer=!m.pretest.includes(i)&&left[q.tier]-->0?q.key:"";
    });
    expect(grade(m).filter(g=>g.scored&&g.correct)).toHaveLength(14);
    const theta=estimateAbility(grade(m));
    expect(routeFor(m)).toBe(harder?"Higher":"Lower");
    for(const i of m.pretest)m.responses[i].answer=m.questions[i].key;
    expect(estimateAbility(grade(m))).toBe(theta);
    expect(advance(structuredClone(e),e.deadline).modules[1].route).toBe(harder?"Higher":"Lower");
  }
});

it("submits flexible modules once, preserves blanks, and gives a ten-minute break with optional early resume",()=>{
  const e=createExam(pool,{mode:"full"},true,0);e.flexible=true;
  answer(e.modules[0],25);
  const submit=()=>({version:e.version,module:e.modules.length,finish:true});
  const first=submit();
  editExam(e,first,20);
  expect(e.modules[1].route).toEqual("Higher");
  editExam(e,first,30);
  expect(e.modules).toHaveLength(2);
  editExam(e,submit(),500);
  expect([e.stage,e.deadline]).toEqual(["break",600500]);
  editExam(e,{version:e.version,module:2,resume:true},1000);
  expect(e.modules[2].section).toBe("Math");
  expect(e.deadline).toBe(2101000);
  editExam(e,submit(),2000);
  expect(e.modules[3].route).toBe("Lower");
  editExam(e,submit(),3000);
  expect(summary(e)).toMatchObject({correct:25,total:90,complete:true});
  expect(JSON.stringify(publicExam(e))).not.toContain('"qa"');
});
it("keeps local reading samples in range across all ten skills",()=>{
  const reading=pool.filter(q=>q.subsection_id?.startsWith("rw-"));
  expect(new Set(reading.map(q=>q.subsection_id)).size).toBe(10);
  for(const q of reading){const words=q.passage!.trim().split(/\s+/).length;expect(words).toBeGreaterThanOrEqual(25);expect(words).toBeLessThanOrEqual(150);}
});
