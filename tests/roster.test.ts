import { it,expect,beforeEach,vi,afterEach } from "vitest";
import { resetMemory } from "./memory";
import { store } from "../lib/atomic-store";
import { digest } from "../lib/customer";
import { capacity,changeRoster,redeem,roster,learnerFor } from "../lib/roster";
import { isEditor,refreshSession } from "../lib/auth";
import type { Session } from "../lib/session-config";
const sponsor:Session={org:"tutor1",user:"sam@example.test",role:"owner",limit:2500,source:"billing"};
async function seed(buyer:string,plan="pro",active=true){
  await store("orgs").setJSON("org/tutor1",{org:"tutor1",email:sponsor.user,active,plan});
  await store("customers").setJSON(digest(sponsor.user),{org:"tutor1",buyer});
}
beforeEach(async()=>{resetMemory();await seed("tutor");});
afterEach(()=>{vi.useRealTimers();});
it("accepts a single invitation once, enforces tenancy and revokes open sessions",async()=>{
  const invite=await changeRoster(sponsor,"add","","Ada");
  const outcomes=await Promise.allSettled([redeem(invite.code!),redeem(invite.code!)]);
  expect(outcomes.filter(r=>r.status==="fulfilled")).toHaveLength(1);
  const s=(outcomes.find(o=>o.status==="fulfilled") as PromiseFulfilledResult<Session>).value;
  expect(await refreshSession(s)).toEqual(s);
  expect(isEditor(s)).toBe(false);expect(isEditor(sponsor)).toBe(false);
  expect(await learnerFor({...s,org:"other"})).toBeUndefined();
  await expect(changeRoster(s,"add","","Extra")).rejects.toThrow();
  await changeRoster(sponsor,"revoke",invite.id,"");
  expect(await refreshSession(s)).toBeNull();
});
it("rechecks payment state and cancels replaced and expired invitations",async()=>{
  vi.useFakeTimers();
  const a=await changeRoster(sponsor,"add","","Ada");
  const b=await changeRoster(sponsor,"reissue",a.id,"");
  await expect(redeem(a.code!)).rejects.toThrow();
  vi.advanceTimersByTime(8*86400000);
  await expect(redeem(b.code!)).rejects.toThrow();
  const c=await changeRoster(sponsor,"reissue",a.id,"");
  const s=await redeem(c.code!);
  await seed("tutor","pro",false);
  expect(await refreshSession(s!)).toBeNull();
});
it("caps learners even for concurrent invitations and denies student roster writes",async()=>{
  expect(await capacity(sponsor)).toBe(10);
  await seed("tutor","studio");expect(await capacity(sponsor)).toBe(30);
  await seed("parent","starter");
  await Promise.allSettled(["A","B"].map(n=>changeRoster(sponsor,"add","",n)));
  expect((await roster(sponsor.org)).learners).toHaveLength(1);
  await seed("student","starter");
  expect(await capacity(sponsor)).toBe(0);
  await expect(changeRoster(sponsor,"add","","C")).rejects.toThrow();
});
