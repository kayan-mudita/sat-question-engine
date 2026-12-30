import { expect,test } from "vitest";
import { answerMatches } from "@/lib/attempts";
// The examples shown beside every student-entered question must match the grader.
test.each([
  ["2.5","2.5",true],["2.5","5/2",true],["2.5","21/2",false],
  ["5/6","5/6",true],["5/6",".8333",true],["5/6","0.833",true],["5/6","0.83",false],["5/6",".83",false],
  ["2/3","0.666",true],["2/3","0.667",true],["2/3",".667",false],
  ["-1/4","-1/4",true],["-1/4","-.25",true],["-1/4","-0.25",true],["-1/4","1/-4",false],
])("key %s, entered %s → %s",(key,given,ok)=>{
  expect(answerMatches("SPR",key,undefined,given)).toBe(ok);
});
