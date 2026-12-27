import type { Item, SpecPack, Tier } from "./specpack";
export const tiers:Tier[]=["Easy","Medium","Hard"];
export function difficulty(sp:{difficulty:Pick<SpecPack["difficulty"],"levers"|"score_to_tier">}, scores:unknown) {
  if(!scores || typeof scores!=="object") return null;
  const points=sp.difficulty.levers.map(l=>(scores as Record<string,number>)[l.name]);
  if(!points.every(p=>Number.isInteger(p)&&p>=0&&p<=2))return null;
  const total=points.reduce((a,b)=>a+b,0);
  const limits=sp.difficulty.score_to_tier;
  const tier:Tier=total<=limits.easy_max?"Easy":total<=limits.medium_max?"Medium":"Hard";
  return {total,tier};
}
export const distribution=(items:Pick<Item,"tier">[])=>tiers.map(t=>items.filter(q=>q.tier===t).length);
