import { NextRequest } from "next/server";
import { editorSession } from "@/lib/auth";
import { sameSite } from "@/lib/customer";
import { decisions, eligible, parseCatalog, publish, readCatalog, reviewKey, vettedCsv, type Decisions } from "@/lib/catalog";
import { getBank } from "@/lib/store";
import { validId } from "@/lib/item-validation";
import { updateJSON } from "@/lib/atomic-store";
import { difficulty, tiers } from "@/lib/difficulty";
import { loadSpecPack } from "@/lib/specpack";
const error=(message:string,status=400)=>Response.json({error:message},{status});
export async function GET(req:NextRequest){
  const s=await editorSession();
  if(!s)return error("Private engine",403);
  const id=req.nextUrl.searchParams.get("bank");
  if(!id){
    const current=await readCatalog();
    return Response.json({count:current?.items.length||0,updated:current?.updated,items:current?.items.map(i=>({tier:i.tier,skill:i.subsection_id}))});
  }
  const bank=validId(id)&&await getBank(s.org,id);
  if(!bank)return error("Set not found",404);
  const ratings=await decisions(bank);
  if(req.nextUrl.searchParams.has("download")){
    try{return new Response(vettedCsv(bank,ratings),{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":"attachment; filename=vetted-"+id+".csv","Cache-Control":"no-store"}});}
    catch{return error("No approved questions.");}
  }
  const rubrics=Object.fromEntries(bank.items.map(q=>{
    const sp=loadSpecPack(q.subsection_id||"");
    return [q.item_id,sp?{...sp.difficulty,rated:difficulty(sp,q.qa?.lever_scores),eligible:eligible(q)}:null];
  }));
  return Response.json({ratings,rubrics,revision:bank.created_at});
}
export async function POST(req:NextRequest){
  const s=await editorSession();
  if(!s||!sameSite(req))return error("Private engine",403);
  const body=await req.json().catch(()=>null);
  if(typeof body?.csv==="string"){
    try{
      const items=await parseCatalog(body.csv);
      const saved=await publish(items);
      return Response.json({added:items.length,count:saved.items.length});
    }catch(e){return error(e instanceof Error ? e.message:"Import failed.");}
  }
  const bank=validId(body?.bank)&&await getBank(s.org,body.bank);
  if(!bank||bank.created_at!==body.revision)return error("The set changed. Reload to review.",409);
  const item=bank.items.find(q=>q.item_id===body.id);
  if(!item||!eligible(item)||body.tier!==null&&!tiers.includes(body.tier))return error("Review or repair the question first.");
  const ratings=await updateJSON<Decisions>("reviews",reviewKey(bank),()=>({}),old=>{
    const next={...old};
    if(body.tier===null)delete next[item.item_id];
    else Object.defineProperty(next,item.item_id,{value:body.tier,enumerable:true});
    return next;
  });
  return Response.json({ratings});
}
