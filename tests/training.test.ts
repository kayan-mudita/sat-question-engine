import {it,expect} from "vitest";
import {calendarDay,schedule,validTraining} from "../lib/training";
import {createExam,editExam,summary} from "../lib/exam";
import {progress} from "../lib/learning";
import {sampleQuestions} from "../lib/practice-samples";
import {listSpecPacks} from "../lib/specpack";
import type {Profile} from "../lib/customer";
const pool=sampleQuestions(),skills=listSpecPacks();
const since="2027-01-02"; // Saturday
const now=new Date(since+"T12:00:00").getTime();
const plan=progress([],pool,now);
const profile:Profile={name:"Maya",skill:"rw-transitions",goal:"full",delivery:"quiz",testDate:"2027-01-30",
  training:{since,days:[2,4,6],longDay:6}};
function build(changes:Partial<Profile>={}){
  return schedule({...profile,...changes},plan,[],since,skills);
}
it("keeps training optional, even on a short timeline",()=>{
  expect(build({training:undefined})).toEqual([]);
  expect(build({testDate:undefined})).toEqual([]);
  expect(build({testDate:since})).toEqual([]);
  expect(build({testDate:"2027-01-01"})).toEqual([]);
  expect(build({testDate:"2027-01-04"}).map(s=>s.mode)).toEqual(["review"]);
  expect(build({training:{since,days:[2],longDay:null}}).every(s=>s.mode==="drill")).toBe(true);
});
it("rejects malformed calendars and duplicated weekdays",()=>{
  for(const days of [[2,2],[-1],[7],[1.5],[]])expect(validTraining({since,days,longDay:null},profile.testDate)).toBe(false);
  expect(validTraining({since,days:[0],longDay:7},profile.testDate)).toBe(false);
  expect(validTraining(profile.training!,"2027-02-29")).toBe(false);
  expect(validTraining(profile.training!,"2028-02-29")).toBe(true);
});
it("uses tighter rehearsal intervals near test day without double booking",()=>{
  const short=build(),long=build({testDate:"2027-06-30"});
  expect(short.filter(s=>s.mode==="full").map(s=>s.date)).toEqual([since,"2027-01-16","2027-01-23"]);
  expect(long.filter(s=>s.mode==="full").slice(0,2).map(s=>s.date)).toEqual([since,"2027-01-30"]);
  expect(short.every(s=>s.date<profile.testDate!)).toBe(true);
  expect(new Set(short.map(s=>s.date)).size).toBe(short.length);
  expect(short.at(-1)?.mode).toBe("review");
  expect(new Set(short.filter(s=>s.skill).map(s=>s.skill)).size).toBeGreaterThan(2);
});
it("supports a chosen first drill and uses completed work as evidence",()=>{
  const prefs={...profile,goal:"drill" as const,training:{since,days:[2,4,6],longDay:null}};
  expect(build(prefs)[0].skill).toBe("rw-transitions");
  const e=createExam(pool,{mode:"drill",skill:prefs.skill,count:1},true,now);
  editExam(e,{module:1,version:e.version,finish:true},now+2000);
  const after=schedule(prefs,progress([e],pool,now+3000),[summary(e)],since,skills);
  expect(after[0].done).toBe(e.id);
  expect(after.slice(1,4).some(s=>s.skill===prefs.skill)).toBe(true);
  expect(schedule(prefs,progress([],[],now),[],since,[]).every(s=>s.mode==="review")).toBe(true);
});
it("keeps calendar weekdays across local daylight-saving changes",()=>{
  expect(calendarDay(new Date(2027,2,14,23,55).getTime())).toBe("2027-03-14");
  const sundays=build({testDate:"2027-03-30",training:{since,days:[0],longDay:null}});
  expect(sundays.slice(-3).map(s=>s.date)).toEqual(["2027-03-14","2027-03-21","2027-03-28"]);
});
