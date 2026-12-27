import { generationPlan } from "./generation-plan";
import { request } from "./browser";
import type {Item} from "./specpack";
export type Row = {skill:string; count:number; tag?:string; keyword?:string; figure?:boolean; source?:boolean};
export type Mix = {easy:number;hard:number;mc:number};
export const row = (skill:string,count=5):Row=>({skill,count});
export function setPlan(rows:Row[],mix:Mix){
  const expanded=rows.flatMap(r=>Array.from({length:r.count},()=>r));
  const math=expanded.filter(r=>!r.skill.startsWith("rw-")).length;
  const weights={easy:mix.easy,medium:100-mix.easy-mix.hard,hard:mix.hard};
  const formats=generationPlan(math,weights,mix.mc);
  const slots=generationPlan(expanded.length,weights,100);
  let index=0;
  return expanded.map((r,i)=>({
    subsection_id:r.skill, count:1, include_rationale:true, source:r.source?"public-domain":undefined,
    constraints:{formats:[r.skill.startsWith("rw-")?"MC":formats[index++].format],tiers:[slots[i].tier],keyword:r.keyword||undefined,figure:r.figure?"required":undefined,type_tags:r.tag?[r.tag]:undefined}
  }));
}
export async function buildSet(rows:Row[],mix:Mix,signal:AbortSignal,append:(item:Item)=>void, warn:(warning:string)=>void){
  for(const body of setPlan(rows,mix)){
    let filled=false;
    for(let attempt=0;attempt<3 && !filled;attempt++){
      signal.throwIfAborted();
      const id=crypto.randomUUID();
      const send=()=>request<{items:Item[];warnings?:string[]}>("/api/generate",body,"POST",signal,id);
      const data=await send().catch(e=>{
        signal.throwIfAborted();
        if(e instanceof TypeError || e instanceof SyntaxError) return send();
        throw e;
      });
      signal.throwIfAborted();
      data.warnings?.forEach(warn);
      if(data.items[0]) { append(data.items[0]);filled=true; }
    }
    if(!filled) throw new Error("No question passed the checks for this skill. Try fewer filters or a different difficulty.");
  }
}
