import { SponsorSetup } from "@/components/SponsorSetup";
import { buyerFor,roster,learnerFor } from "@/lib/roster";
import { StudentSetup } from "@/components/StudentSetup";
import { redirect } from "next/navigation";
import { getSession,isEditor } from "@/lib/auth";
import { listSpecPacks } from "@/lib/specpack";
import { profile } from "@/lib/customer";
import { Gate } from "@/components/Brand";
import { Setup } from "@/components/Setup";
export const metadata = {title:"Set up your workspace"};
export default async function Onboarding(){
  const s = await getSession();
  if (!s) redirect("/login");
  const buyer=await buyerFor(s);
  if(buyer!=="student"){
    const record=await roster(s.org);
    if(record.setup||record.learners.length)redirect("/coach");
    return <Gate signed><SponsorSetup family={buyer==="parent"}/></Gate>;
  }
  const learner=await learnerFor(s);
  if(!isEditor(s))return <Gate signed><StudentSetup sponsored={s.source==="sponsored"} initial={await profile(s)??(learner?{name:learner.name,skill:"alg-linear-eq-one-var",delivery:"quiz",target:learner.setup?.target,testDate:learner.setup?.date}:null)} skills={listSpecPacks().filter(s=>s.status==="ready")}/></Gate>;
  return <Gate signed><Setup initial={await profile(s)} skills={listSpecPacks().filter(s=>s.status==="ready")}/></Gate>;
}
