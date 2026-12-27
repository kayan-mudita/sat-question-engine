import { listSpecPacks } from "@/lib/specpack";
import { redirect } from "next/navigation";
import { studentSession } from "@/lib/student";
import { TestRoom } from "@/components/TestRoom";
export const metadata={title:"Practice test"};
export default async function Test({searchParams}:{searchParams:Promise<{id?:string}>}){
  const {id}=await searchParams;
  if(!await studentSession())redirect("/login");
  if(!id)redirect("/learn");
  return <TestRoom id={id} skills={listSpecPacks()}/>;
}
