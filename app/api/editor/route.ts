import { NextRequest } from "next/server";
import { editorSession } from "@/lib/auth";
import { listBanks,getBank } from "@/lib/store";
import { readCatalog,eligible,questionText,publish,vettedCsv,parseCatalog } from "@/lib/catalog";
import { validId } from "@/lib/item-validation";
import { readingStats } from "@/lib/exemplars";
import { loadSpecPack } from "@/lib/specpack";
import { difficulty,tiers } from "@/lib/difficulty";
import { sameSite } from "@/lib/customer";
import { answerMatches } from "@/lib/attempts";
const send=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const error=(message:string,status=400)=>send({error:message},status);
export async function GET(req:NextRequest){
  const s=await editorSession();
  if(!s)return error("Private editor only.",403);
  const id=req.nextUrl.searchParams.get("set");
  const live=(await readCatalog())?.items||[];
  if(!id){
    const banks=await listBanks(s.org);
    return send({sets:banks.map(b=>({id:b.id,name:b.name,count:b.items.length})),count:live.length,
      stock:live.map(q=>({skill:q.subsection_id,tier:q.tier}))});
  }
  const master=id==="published";
  const bank=!master&&validId(id)?await getBank(s.org,id):null;
  if(!master&&!bank)return error("Set unavailable.",404);
  const items=bank?.items??live;
  const fp=new Map(live.map(q=>[q.item_id,q]));
  const skills=Object.fromEntries([...new Set(items.map(q=>q.subsection_id||""))].map(id=>{
    const sp=loadSpecPack(id);
    return [id,sp&&{label:sp.meta.subsection,reference:readingStats(id),levers:sp.difficulty.levers,
      limits:sp.difficulty.score_to_tier,overrides:sp.difficulty.overrides,
      definitions:sp.distractor_archetypes.definitions,types:Object.fromEntries(sp.type_taxonomy.map(t=>[t.tag,t.definition]))}];
  }));
  return send({revision:bank?.created_at,skills,questions:items.map(q=>{
    const sp=skills[q.subsection_id||""],old=fp.get(q.item_id);
    const same=old&&questionText(old)===questionText(q)&&old.key===q.key&&old.rationale===q.rationale&&old.spr_accepted_forms===q.spr_accepted_forms&&
      JSON.stringify(old.options)===JSON.stringify(q.options);
    return {item:q,live:same?old?.tier:undefined,eligible:master||!!q.rationale?.trim()&&eligible(q),
      rated:sp?difficulty({difficulty:{levers:sp.levers,score_to_tier:sp.limits}},q.qa?.lever_scores):null};
  })});
}
export async function POST(req:NextRequest){
  const s=await editorSession();
  if(!s||!sameSite(req))return error("Private editor only.",403);
  const body=await req.json().catch(()=>null);
  if(!validId(body?.set)||!validId(body?.id))return error("Choose a saved question.");
  const bank=await getBank(s.org,body.set);
  if(!bank||bank.created_at!==body.revision)return error("Set changed. Reload before reviewing.",409);
  const q=bank.items.find(v=>v.item_id===body.id);
  if(!q)return error("Question unavailable.",404);
  if(body.action==="check")return send({correct:answerMatches(q.format,q.key,q.spr_accepted_forms,body.answer)});
  if(body.action!=="publish"||!tiers.includes(body.tier)||!eligible(q)||!q.rationale?.trim())return error("Check the key, explanation, passage and verification before approval.");
  try{
    // Direct publication uses the same signed serialization as manual CSV imports.
    const clean=await parseCatalog(vettedCsv({...bank,items:[q]},{[q.item_id]:body.tier}));
    const saved=await publish(clean);
    return send({count:saved.items.length});
  }catch(e){return error(e instanceof Error?e.message:"Unable to publish.");}
}
