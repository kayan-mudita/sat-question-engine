import { expect,test } from "vitest";
import { addMark,parseMarks,removeMark } from "@/lib/marks";
const text={p:"Farms let visitors pick fruit.",s:"Which choice fits?"};
test("highlight offsets round trip and out-of-range offsets are dropped",()=>{
  expect(parseMarks("p0-5,s6-12",text)).toEqual([{pane:"p",start:0,end:5},{pane:"s",start:6,end:12}]);
  expect(parseMarks("p0-500",text)).toEqual([]);
});
test("highlights saved as words still resolve",()=>{
  expect(parseMarks("visitors",text)).toEqual([{pane:"p",start:10,end:18}]);
  expect(parseMarks("choice",text)).toEqual([{pane:"s",start:6,end:12}]);
  expect(parseMarks("absent",text)).toEqual([]);
});
test("overlapping highlights merge within a pane and a click removes one",()=>{
  const marks=addMark(addMark([{pane:"s",start:0,end:5}],{pane:"p",start:0,end:8}),{pane:"p",start:6,end:14});
  expect(marks).toEqual([{pane:"s",start:0,end:5},{pane:"p",start:0,end:14}]);
  expect(removeMark(marks,"p",7)).toEqual([{pane:"s",start:0,end:5}]);
  expect(addMark([],{pane:"p",start:4,end:4})).toEqual([]);
});
