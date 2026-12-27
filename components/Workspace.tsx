"use client";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { ChartColumn, Home, Layers, Plus, Settings2 } from "lucide-react";
import { Brand, SignOut } from "./Brand";
import { message, request, type Skill } from "@/lib/browser";
import type { Profile } from "@/lib/customer";

type WorkspaceData = { user: string; org: string; owner: boolean; plan: string; limit: number; pool: boolean; skills: Skill[]; profile: Profile | null };
const Context = createContext<WorkspaceData | null>(null);
export function useWorkspace(){
  const context = useContext(Context);
  if(!context) throw new Error("Missing workspace");
  return context;
}
export function useResource<T>(path: string){
  const [data,set] = useState<T>();
  const [error,fail] = useState("");
  const [revision,refresh] = useState(0);
  useEffect(()=>{
    const controller = new AbortController();
    fail("");set(undefined);
    if(path) request<T>(path, undefined, "GET",controller.signal).then(set).catch(e=>{if(!controller.signal.aborted) fail(message(e));});
    return ()=>controller.abort();
  },[path,revision]);
  return {data,error,reload:()=>refresh(r=>r+1)};
}
export function Waiting({resource}:{resource:{error:string;reload:()=>void}}){
  return resource.error ? <div role="alert" className="error">{resource.error} <button onClick={resource.reload}>Retry</button></div> : <p role="status">Loading…</p>;
}
export function Workspace({value,children}:{value:WorkspaceData;children:React.ReactNode}){
  const path = usePathname();
  const usage = useResource<{used:number}>("/api/usage");
  const name = value.profile?.name || value.user;
  return <Context.Provider value={value}><div className="workspace">
    <aside className="rail"><Brand home="/dashboard"/><a className="btn" href="/generate"><Plus/> New set</a>
      <nav>{[["/dashboard","Home",Home],["/admin","Review desk",Layers],["/library","My sets",Layers],["/analytics","Results",ChartColumn],["/publish","Publish CSV",Layers],["/account","Account",Settings2]].map(([href,label,Icon])=>
        <a key={String(href)} aria-current={path===href ? "page":undefined} href={String(href)}><Icon/>{String(label)}</a>)}</nav>
      <div className="rail-bottom stack">
        <a href="/account" className="quota">{value.plan}{usage.data && <><progress value={usage.data.used} max={value.limit}/><small>{usage.data.used.toLocaleString()} / {value.limit.toLocaleString()} this month</small></>}</a>
        <div className="row"><div className="avatar">{name[0].toUpperCase()}</div><div className="truncate"><b>{name}</b><SignOut/></div></div>
      </div>
    </aside>
    <main className="desk">{children}</main>
  </div></Context.Provider>;
}
export function SkillSelect({skills,selected,onChange}:{skills:Skill[];selected:string;onChange:(s:string)=>void}){
  return <select aria-label="Skill" value={selected} onChange={e=>onChange(e.target.value)}>
    {[...new Set(skills.map(s=>s.domain))].map(d=><optgroup key={d} label={d}>{skills.filter(s=>s.domain===d).map(s=><option key={s.id} value={s.id}>{s.subsection}</option>)}</optgroup>)}
  </select>;
}
