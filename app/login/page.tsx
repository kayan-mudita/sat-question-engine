import { redirect } from "next/navigation";
import { Access } from "@/components/Access";
import { getSession } from "@/lib/auth";
export const metadata = { title: "Sign in" };
export default async function Login({ searchParams }: {searchParams: Promise<{e?:string}>}) {
  if (await getSession()) redirect("/dashboard");
  return <Access invalid={!!(await searchParams).e}/>;
}
