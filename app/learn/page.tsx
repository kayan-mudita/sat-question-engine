import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { profile,identity } from "@/lib/customer";
import { studentSession } from "@/lib/student";
import { StudentHome } from "@/components/StudentHome";
export const metadata={title:"My practice"};
export default async function Learn({searchParams}:{searchParams:Promise<{tab?:string;skill?:string;billing?:string;demo?:string}>}){
  const session=await studentSession();
  if(!session&&await getSession())redirect("/coach");
  if(!session)redirect(await identity()?"/plans":"/login");
  const prefs=await profile(session);
  if(!prefs?.goal)redirect("/onboarding");
  const query=await searchParams;
  return <StudentHome profile={prefs} email={session.source==="sponsored"?"Sponsored learner":session.user} billing={session.source==="billing"} query={query}/>;
}
