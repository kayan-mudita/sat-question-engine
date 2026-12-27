import { redirect } from "next/navigation";
import { identity } from "@/lib/customer";
import { Gate } from "@/components/Brand";
import { Continue } from "@/components/Access";
export default async function Success(){
  if (!await identity()) redirect("/login");
  return <Gate signed><Continue/></Gate>;
}
