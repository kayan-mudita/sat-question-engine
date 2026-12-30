import { parseString } from "@fast-csv/parse";
import { createHmac } from "node:crypto";
import { store, updateJSON } from "./atomic-store";
import { studentReady, validateItem } from "./item-validation";
import { loadSpecPack, type Item, type Tier } from "./specpack";
import { authSecret } from "./session-config";
import { itemsToCsv } from "./export";
import type { Bank } from "./store";
import { tiers } from "./difficulty";
export type Decisions = Record<string,Tier>;
export type Catalog = { items:Item[]; updated:string };
export const readCatalog=():Promise<Catalog|null>=>store("practice-catalog").get("published",{type:"json"});
export const reviewKey=(bank:Bank)=>bank.org+"/"+bank.id+"/"+bank.created_at.replace(/:/g,"-");
export async function decisions(bank:Bank):Promise<Decisions>{
  return await store("reviews").get(reviewKey(bank),{type:"json"})??{};
}
export function eligible(q:Item) {
  if(!studentReady(q)||validateItem(q).length||!q.subsection_id)return false;
  const skill=loadSpecPack(q.subsection_id);
  if(!skill)return false;
  if(skill.meta.test==="Reading and Writing"){
    const words=q.passage?.trim().split(/\s+/).length||0;
    if(words<25||words>150)return false;
  }
  if(q.format==="MC")return /^[ABCD]$/.test(q.key);
  return skill.meta.test==="Math"&&/^-?(?=.{1,5}$)(?:\d+\.?\d*|\.\d+|\d+\/\d+)$/.test(q.key)&&!(/\/0+$/.test(q.key));
}
function proof(csv:string){
  return createHmac("sha256",process.env.CATALOG_SECRET||authSecret()).update("setwise-approved-v1\n"+csv).digest("hex");
}
export function vettedCsv(bank:Bank,ratings:Decisions){
  const items=bank.items.filter(q=>Object.hasOwn(ratings,q.item_id)&&tiers.includes(ratings[q.item_id])&&eligible(q))
    .map(q=>({...q,tier:ratings[q.item_id]}));
  if(!items.length)throw new Error("Approve at least one question first.");
  const [header]=itemsToCsv(items).split("\n");
  return [header+',"approval"', ...items.map(q=>{
    const data=itemsToCsv([q]);
    return data.slice(header.length+1)+',"'+proof(data)+'"';
  })].join("\n");
}
export async function parseCatalog(csv:string){
  if(typeof csv!=="string"||csv.length>5000000)throw new Error("Select a vetted CSV up to 5 MB.");
  const rows=await new Promise<Record<string,string>[]>((resolve,reject)=>{
    const result:Record<string,string>[]=[];
    parseString(csv.replace(/^\uFEFF/,""),{headers:true,ignoreEmpty:true,strictColumnHandling:true})
      .on("error",()=>reject(new Error("Malformed CSV."))).on("data-invalid",()=>reject(new Error("Missing or extra columns.")))
      .on("data",r=>result.push(r)).on("end",()=>resolve(result));
  });
  if(!rows.length||rows.length>2000) throw new Error("Import 1–2,000 approved questions.");
  const ids=new Set();
  return rows.map((row,i)=>{
    const text=(key:string)=>(row[key]||"").replace(/^'(?=\s*[=+@-])/,"");
    const error=new Error("Question "+(i+1)+" is invalid, changed, duplicated, or missing approval. Re-export your vetted CSV.");
    try{
      const q:Item={item_id:text("item_id"),subsection_id:text("subsection_id"),tier:text("tier") as Tier,type_tag:text("type_tag"),
        format:text("format") as Item["format"],stem:text("stem"),passage:text("passage")||undefined,attribution:text("attribution")||undefined,
        options:row.format==="MC"?{A:text("option_A"),B:text("option_B"),C:text("option_C"),D:text("option_D")}:undefined,
        figure:row.figure_json?JSON.parse(row.figure_json):undefined,optionFigures:row.option_figures_json?JSON.parse(row.option_figures_json):undefined,
        key:text("key"),spr_accepted_forms:text("spr_accepted_forms")||undefined,rationale:text("rationale")||undefined};
      if(!eligible(q)||ids.has(q.item_id)||proof(itemsToCsv([q]))!==row.approval)throw error;
      ids.add(q.item_id);return q;
    }catch{throw error;}
  });
}
export const questionText=(q:Item)=>JSON.stringify([q.passage||"",q.stem,q.figure,q.optionFigures]).toLowerCase().replace(/\s+/g," ");
export function publish(items:Item[]){
  return updateJSON<Catalog>("practice-catalog","published",()=>({items:[],updated:""}),old=>{
    const all=new Map(old.items.map(q=>[q.item_id,q]));
    items.forEach(q=>all.set(q.item_id,q));
    const merged=[...all.values()];
    if(new Set(merged.map(questionText)).size!==merged.length)throw new Error("Duplicate question text. Remove duplicates and try again.");
    return {items:merged,updated:new Date().toISOString()};
  });
}
