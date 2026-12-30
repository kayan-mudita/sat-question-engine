import { listSpecPacks } from "@/lib/specpack";
import { redirect } from "next/navigation";
import { profile } from "@/lib/customer";
import { studentSession } from "@/lib/student";
import { TestRoom } from "@/components/TestRoom";
export const metadata={title:"Practice test"};
export default async function Test({searchParams}:{searchParams:Promise<{id?:string}>}){
  const {id}=await searchParams;
  const session=await studentSession();
  if(!session)redirect("/login");
  if(!id)redirect("/learn");
  const prefs=await profile(session).catch(()=>null);
  return <TestRoom id={id} name={prefs?.name||""} skills={listSpecPacks()}/>;
}
