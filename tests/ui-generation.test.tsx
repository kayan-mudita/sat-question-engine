import React from "react";
import TestRenderer, {act} from "react-test-renderer";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {Composer} from "../components/Composer";
import {buildSet,row} from "../lib/build-set";

vi.mock("../components/Workspace",()=>({
  useWorkspace:()=>({skills:[{id:"alg-linear-eq-one-var",test:"Math",subsection:"Linear"},{id:"alg-linear-functions",test:"Math",subsection:"Functions"}]}),
  useResource:()=>({}), SkillSelect:()=>null
}));
vi.mock("../components/Question",()=>({Review:({items}:any)=><div data-size={items.length}/>}));
let view:TestRenderer.ReactTestRenderer;
const mix={easy:20,hard:20,mc:80};
beforeEach(()=>{
  vi.stubGlobal("window",{addEventListener:vi.fn(),removeEventListener:vi.fn(),scrollTo:vi.fn()});
  vi.stubGlobal("fetch",vi.fn());
});
afterEach(async()=>{if(view)await act(async()=>view.unmount());vi.unstubAllGlobals();});
async function start(){
  await act(async()=>{view=TestRenderer.create(<Composer mixed/>)});
  await act(async()=>{view.root.findByType("form").props.onSubmit({preventDefault:vi.fn()});});
}
it("uses actual returned questions, tops up rejected slots and fills multiple skills",async()=>{
  const send=vi.mocked(fetch);
  send.mockResolvedValueOnce(Response.json({items:[]})).mockImplementation(async()=>Response.json({items:[{item_id:"q"}]}));
  await start();
  expect(send).toHaveBeenCalledTimes(6);
  expect(view.root.findByProps({"data-size":5})).toBeDefined();
});
it("Stop aborts the current request and prevents further chunks",async()=>{
  let signal:AbortSignal|undefined;
  vi.mocked(fetch).mockImplementation(async(_,opts)=>{
    signal=opts?.signal as AbortSignal;
    return new Promise((_,reject)=>signal!.addEventListener("abort",()=>reject(new DOMException("Aborted","AbortError"))));
  });
  await start();
  await act(async()=>view.root.findAllByType("button").find(b=>b.children.includes("Stop"))!.props.onClick());
  expect(signal?.aborted).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(1);
});
it("replays the same id on transport failure and caps empty responses",async()=>{
  const send=vi.mocked(fetch);
  send.mockRejectedValueOnce(new TypeError()).mockImplementation(async()=>Response.json({items:[]}));
  await expect(buildSet([row("rw-transitions",1)],mix,new AbortController().signal,vi.fn(),vi.fn())).rejects.toThrow("No question");
  expect(send).toHaveBeenCalledTimes(4);
  const ids=send.mock.calls.map(([,opts])=>new Headers(opts?.headers).get("idempotency-key"));
  expect(ids[0]).toBe(ids[1]);expect(new Set(ids).size).toBe(3);
});
