import {afterEach,beforeEach,it,vi,expect} from "vitest";
import {resetMemory} from "./memory";
import {eligible,vettedCsv,parseCatalog,publish,readCatalog} from "../lib/catalog";
import {itemsToCsv} from "../lib/export";
import type {Bank} from "../lib/store";
import type {Item} from "../lib/specpack";

const q:Item={item_id:"q1",type_tag:"solve-basic",subsection_id:"alg-linear-eq-one-var",format:"SPR",tier:"Medium",key:"-2",stem:"If x + 2 = 0, what is x?",
  rationale:'Subtract 2.\nCheck by substituting "-2".',figure:{kind:"table",headers:["x","y"],rows:[[1,3],[3,5]]}};
const bank:Bank={id:"set",name:"Test",org:"local",created_by:"editor",created_at:"2026-01-01",params:{},subsection_id:q.subsection_id!,items:[q,{...q,item_id:"q2",stem:"If x + 4 = 2, find x."}]};
beforeEach(()=>{resetMemory();vi.stubEnv("CATALOG_SECRET","test-catalog-signing-secret-only");});
afterEach(()=>vi.unstubAllEnvs());
it("exports approved rows only, preserves content and applies the editor's rating",async()=>{
  const csv=vettedCsv(bank,{q1:"Hard"});
  const rows=await parseCatalog(csv);
  expect(rows).toEqual([{...q,tier:"Hard"}]);
  await publish(rows);
  await publish(rows);
  expect((await readCatalog())?.items).toEqual(rows);
  await expect(publish([{...q,item_id:"other"}])).rejects.toThrow(/Duplicate/);
  expect((await readCatalog())?.items).toHaveLength(1);
});
it("blocks unapproved, modified, duplicate, ungradable and failed content",async()=>{
  const csv=vettedCsv(bank,{q1:"Hard"});
  expect(()=>vettedCsv(bank,{})).toThrow();
  expect(eligible({...q,key:"1/0"})).toBe(false);
  expect(eligible({...q,subsection_id:"rw-transitions"})).toBe(false);
  expect(eligible({...q,qa:{verification:"failed"}})).toBe(false);
  await expect(parseCatalog(itemsToCsv([q]))).rejects.toThrow();
  await expect(parseCatalog(csv.replace("Hard","Easy"))).rejects.toThrow();
  await expect(parseCatalog(csv+"\n"+csv.slice(csv.indexOf("\n")+1))).rejects.toThrow();
});
