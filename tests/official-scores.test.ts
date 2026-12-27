import {beforeEach,it,expect,vi} from "vitest";
import {NextRequest} from "next/server";
import {resetMemory} from "./memory";
import {store} from "../lib/atomic-store";
import {getSession} from "../lib/auth";
import {digest} from "../lib/customer";
import {learnerSession} from "../lib/roster";
import {GET,POST} from "../app/api/official-scores/route";
import type {Session} from "../lib/session-config";
vi.mock("../lib/auth",async original=>({...await original<typeof import("../lib/auth")>(),getSession:vi.fn()}));
const origin="http://localhost:3135";
const parent:Session={org:"family",user:"parent@example.test",source:"billing",role:"owner",limit:500};
const student=learnerSession("family","maya");
const url=(learner?:string)=>origin+"/api/official-scores"+(learner?"?learner="+learner:"");
const get=(learner?:string)=>GET(new NextRequest(url(learner)));
const save=(body:unknown,learner?:string,host=origin)=>POST(new NextRequest(url(learner),{
  method:"POST",headers:{origin:host,"content-type":"application/json"},body:JSON.stringify(body)}));
const score={action:"save",source:"bluebook",date:"2026-01-02",reading:650,math:700,shared:false};
const as=(s:Session|null)=>vi.mocked(getSession).mockResolvedValue(s);
beforeEach(async()=>{
  resetMemory();as(student);
  await store("customers").setJSON(digest(parent.user),{org:"family",buyer:"parent"});
  await store("orgs").setJSON("org/family",{org:"family",email:parent.user,active:true,plan:"starter"});
  await store("rosters").setJSON("family",{learners:[{id:"maya",name:"Maya",lessons:[]}]});
});
it("keeps scores private until the student explicitly shares and can revoke sharing",async()=>{
  const r=await save(score);
  expect(r.status).toBe(200);
  const {scores:[created]}=await r.json();
  expect(created).toMatchObject({source:"bluebook",reading:650,math:700,shared:false,recordedBy:"student"});
  as(parent);expect((await (await get("maya")).json()).scores).toEqual([]);
  as(student);
  await save({...score,id:created.id,shared:true});
  as(parent);
  expect((await (await get("maya")).json()).scores).toHaveLength(1);
  expect((await save({...score,id:created.id},"maya")).status).toBe(400);
  as(student);await save({...score,id:created.id,shared:false});
  as(parent);expect((await (await get("maya")).json()).scores).toEqual([]);
});
it("records a parent's score for the student and preserves authorship and date ordering",async()=>{
  as(parent);
  const first=await (await save(score,"maya")).json();
  const id=first.scores[0].id;
  expect(first.scores[0]).toMatchObject({recordedBy:"parent",shared:true});
  await save({...score,source:"sat",date:"2026-02-03",reading:710},"maya");
  as(student);
  const data=await (await get()).json();
  expect(data.scores.map((s:any)=>s.date)).toEqual(["2026-02-03","2026-01-02"]);
  expect((await save({action:"delete",id})).status).toBe(400);
  as(parent);await save({...score,id,reading:680},"maya");
  expect((await (await get("maya")).json()).scores.find((s:any)=>s.id===id).reading).toBe(680);
  await save({action:"delete",id},"maya");
  as(student);expect((await (await get()).json()).scores).toHaveLength(1);
});
it("rejects fabricated sources, invalid ranges, fractional scores and future dates",async()=>{
  for(const patch of [{reading:810},{math:190},{reading:655},{math:650.5},{date:"2099-01-01"},{date:"2026-02-31"},{source:"setwise"},{shared:"true"},{id:""}]){
    expect((await save({...score,...patch})).status).toBe(400);
  }
  expect((await (await get()).json()).scores).toEqual([]);
});
it("does not grant access to another learner, tutor, editor or unauthenticated user",async()=>{
  expect((await get("maya")).status).toBe(403);
  as(parent);expect((await get("other")).status).toBe(403);
  as({...parent,org:"other"});expect((await get("maya")).status).toBe(403);
  as(null);expect((await get()).status).toBe(403);
  as(parent);await store("customers").setJSON(digest(parent.user),{org:"family",buyer:"tutor"});
  expect((await get("maya")).status).toBe(403);
});
it("revokes parent and sponsored student access after removal and rejects foreign-origin writes",async()=>{
  expect((await save(score,undefined,"https://elsewhere.example")).status).toBe(403);
  await store("rosters").setJSON("family",{learners:[{id:"maya",name:"Maya",revoked:true,lessons:[]}]});
  expect((await get()).status).toBe(403);
  as(parent);expect((await get("maya")).status).toBe(403);
});
it("keeps independent records private and leaves Setwise exam history untouched",async()=>{
  as({source:"seeded",role:"member",org:"own",user:"solo",limit:500});
  await save({...score,shared:true});
  const data=await (await get()).json();
  expect(data.canShare).toBe(false);expect(data.scores[0].shared).toBe(false);
  expect((await store("student-exams").list({})).blobs).toEqual([]);
  await save({action:"delete",id:data.scores[0].id});
  expect((await (await get()).json()).scores).toEqual([]);
});
