import { redirect } from "next/navigation";
import { getSession, isEditor, canManagePool } from "@/lib/auth";
import { profile, identity } from "@/lib/customer";


import { listSpecPacks } from "@/lib/specpack";
import { Workspace } from "@/components/Workspace";

export default async function WorkspaceLayout({children}:{children:React.ReactNode}){
  const session = await getSession();
  if (!session) redirect(await identity() ? "/plans" : "/login");
  if(!isEditor(session)) redirect("/learn");
  const prefs = await profile(session);
  return <Workspace value={{user:session.user, org:session.org, owner:session.role==="owner", pool:canManagePool(session),
    plan:"Workspace", limit:session.limit, skills:listSpecPacks().filter(s=>s.status==="ready"), profile:prefs}}>
    {children}</Workspace>;
}
