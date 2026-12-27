export interface Plan {
  id: "starter" | "pro" | "studio";
  name: string;
  priceUsd: number;
  monthlyItems: number;
  blurb: string;
}
export const PLANS: Plan[] = [
  { id: "starter", name: "Starter", priceUsd: 49, monthlyItems: 500, blurb: "For occasional practice." },
  { id: "pro", name: "Pro", priceUsd: 149, monthlyItems: 2500, blurb: "For a regular study routine." },
  { id: "studio", name: "Studio", priceUsd: 399, monthlyItems: 10000, blurb: "For intensive practice." },
];
export function getPlan(id: string): Plan | null { return PLANS.find((p) => p.id === id) ?? null; }

export const buyers=["tutor","parent","student"] as const;
export type Buyer=typeof buyers[number];
export function audience(value:unknown):Buyer {
  return value==="tutor"||value==="parent"?value:"student";
}
export function planFor(buyer:Buyer,id:Plan["id"]){
  return buyer==="tutor"?id!=="starter":id==="starter";
}
export const offer=(buyer:Buyer,id:Plan["id"])=>buyer==="tutor"
  ?(id==="studio"?"Up to 30 learners":"Up to 10 learners")
  :buyer==="parent"?"One sponsored learner":"Personal practice";
