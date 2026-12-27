import type { Item, Tier } from "./specpack";

// Internal practice scale only. These three parameter sets are engineering
// assumptions. Replace with calibrated per-item values on a common scale
// once representative student response data and an anchor study exist.
const parameters: Record<Tier, {location:number; discrimination:number}> = {
  Easy:   {location:-0.8, discrimination:0.80},
  Medium: {location: 0.0, discrimination:1.25},
  Hard:   {location: 0.8, discrimination:1.65},
};
type Observation={question:Pick<Item,"tier"|"format">; correct:boolean; scored:boolean};

export function estimateAbility(observations:Observation[]) {
  const items=observations.filter(r=>r.scored).map(({question,correct})=>({
    ...parameters[question.tier],correct, floor:question.format==="MC"?0.15:0,
  }));
  if(!items.length)throw new Error("Routing requires scored questions.");
  // Digital SAT Suite Technical Manual §6.2.1, uniform prior over 101
  // quadrature points. Use log likelihoods to preserve small probabilities.
  const grid=Array.from({length:101},(_,i)=>{
    const theta=(i-50)/10;
    let logLikelihood=0;
    for(const {location,discrimination,floor,correct} of items){
      const p=floor+(1-floor)/(1+Math.exp(discrimination*(location-theta)));
      logLikelihood+=correct?Math.log(p):Math.log1p(-p);
    }
    return {theta,logLikelihood};
  });
  const peak=Math.max(...grid.map(x=>x.logLikelihood));
  let mass=0,moment=0;
  for(const {theta,logLikelihood} of grid){
    const weight=Math.exp(logLikelihood-peak);
    moment+=theta*weight;
    mass+=weight;
  }
  return moment/mass;
}
