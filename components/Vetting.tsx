"use client";
import { useEffect, useState } from "react";
import { message, request } from "@/lib/browser";
import { tiers } from "@/lib/difficulty";
import type { Item,Tier,SpecPack } from "@/lib/specpack";
import type { Bank } from "@/lib/store";
import type { Decisions } from "@/lib/catalog";
import { useResource, Waiting } from "./Workspace";

type Rubric=SpecPack["difficulty"] & {rated:{tier:Tier;total:number}|null;eligible:boolean};
export function useApproval(bank:Bank){
  const path="/api/catalog?bank="+encodeURIComponent(bank.id);
  const resource=useResource<{ratings:Decisions;rubrics:Record<string,Rubric>;revision:string}>(path);
  const [ratings,set]=useState<Decisions>({});
  const [error,fail]=useState("");
  const [busy,wait]=useState(false);
  useEffect(()=>{if(resource.data)set(resource.data.ratings)},[resource.data]);
  async function rate(id:string,tier:Tier|null){
    wait(true); fail("");
    try{set((await request("/api/catalog",{bank:bank.id,id,tier,revision:bank.created_at})).ratings);}
    catch(e){fail(message(e));}finally{wait(false);}
  }
  const approved=Object.values(ratings);
  const summary=!resource.data ? <Waiting resource={resource}/> :
    <div className="paper stack">
      <div className="eyebrow">Private review</div>
      <h3>{approved.length} of {bank.items.length} vetted</h3>
      <p>Check each answer and rate its difficulty below. Saving edits resets approvals. Only a vetted CSV can enter student practice.</p>
      <div className="row">{tiers.map(t=><b key={t}>{approved.filter(v=>v===t).length} {t}</b>)}</div>
      <div className="row">{!!approved.length && <a className="btn compact" href={path+"&download=1"}>Export vetted CSV</a>}<a href="/publish" className="text-link">Import to student catalog</a></div>
      {error && <p role="alert" className="error">{error}</p>}
    </div>;
  return {summary,rate,ratings,rubrics:resource.data?.rubrics,busy};
}
export function Approve({item,audit}:{item:Item;audit:ReturnType<typeof useApproval>}){
  const rubric=audit.rubrics?.[item.item_id];
  const rating=audit.ratings[item.item_id];
  const [tier,choose]=useState(item.tier);
  if(!audit.rubrics)return null;
  if(!rubric?.eligible)return <p className="error">Fix this question before approval.</p>;
  return <div className="stack"><details><summary>Difficulty rubric · {rubric.rated? rubric.rated.total+" points → "+rubric.rated.tier:"Requires human rating"}</summary>
    <p>Score each criterion 0–2. Easy up to {rubric.score_to_tier.easy_max}, Medium up to {rubric.score_to_tier.medium_max}, Hard above that.</p>
    {rubric.levers.map(l=><p key={l.name} className="inset"><b>{l.name} {item.qa?.lever_scores?.[l.name]??""}</b><br/>0 · {l.score_0}<br/>1 · {l.score_1}<br/>2 · {l.score_2}</p>)}
    {rubric.overrides?.map((rule,i)=><p key={i} className="inset">{rule.condition} → {rule.action}</p>)}</details>
    {rating ? <div className="between success">Vetted · {rating}<button disabled={audit.busy} onClick={()=>audit.rate(item.item_id,null)}>Undo approval</button></div> :
      <div className="row"><select className="fit" aria-label="Reviewed difficulty" value={tier} onChange={e=>choose(e.target.value as Tier)}>{tiers.map(t=><option key={t}>{t}</option>)}</select>
        <button disabled={audit.busy} className="btn compact" onClick={()=>audit.rate(item.item_id,tier)}>Approve question</button></div>}
  </div>;
}
