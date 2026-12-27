import { redirect } from "next/navigation";
import { getSession,isEditor } from "@/lib/auth";
import { buyerFor,roster } from "@/lib/roster";
import { Coach } from "@/components/Coach";
export async function SponsorHome({role}:{role?:"parent"|"tutor"}){
  const s=await getSession();
  if(!s)redirect("/login");
  if(isEditor(s))redirect("/dashboard");
  const buyer=await buyerFor(s);
  if(buyer==="student")redirect("/learn");
  const record=await roster(s.org);
  if(!record.setup&&!record.learners.length)redirect("/onboarding");
  if(role!==buyer)redirect(buyer==="parent"?"/family":"/tutor");
  return <Coach family={buyer==="parent"}/>;
}
