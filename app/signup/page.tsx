import { audience } from "@/lib/plans";
import { redirect } from "next/navigation";
import { Access } from "@/components/Access";
import { identity } from "@/lib/customer";
import { getSession } from "@/lib/auth";
export const metadata = { title: "Create account" };
export default async function Signup({ searchParams }: {searchParams: Promise<{plan?:string;for?:string}>}) {
  if (await getSession()) redirect("/dashboard");
  const {plan,for:role} = await searchParams;
  const buyer=audience(role);
  if (await identity()) redirect("/plans?for="+buyer+"&plan="+encodeURIComponent(plan || ""));
  return <Access signup plan={plan} buyer={buyer}/>;
}
