"use client";
import {useState} from "react";
import { SignOut } from "./Brand";
import { useWorkspace, useResource, Waiting } from "./Workspace";
import { message, request, prettyDate } from "@/lib/browser";
import type { OrgConfig, Preset } from "@/lib/orgconfig";
import type { RunRecord } from "@/lib/store";

export function Account({billingError}:{billingError:boolean}){
  const {user,plan,limit,profile,owner,pool}=useWorkspace();
  const usage=useResource<{used:number}>("/api/usage");
  const config=useResource<OrgConfig>("/api/org");
  const presets=useResource<{presets:Preset[]}>("/api/presets");
  const [error,fail]=useState("");
  const [status,note]=useState("");
  const [history,show]=useState(false);
  const runs=useResource<{runs:RunRecord[]}>(history?"/api/runs":"");
  async function save(form:HTMLFormElement){
    fail("");note("");
    try{await request("/api/org",Object.fromEntries(new FormData(form)),"PUT");note("Worksheet branding updated.");}
    catch(e){fail(message(e));}
  }
  return <div className="reading stack spacious"><h1>Account</h1>
    <section className="paper stack"><div className="between"><h3>{profile?.name || "Your workspace"}</h3><SignOut/></div>
      <p>{user} · {owner?"Owner":"Member"}</p><a href="/onboarding" className="text-link">Update teaching preferences</a>
    </section>
    <section className="paper stack"><h3>{plan} · Monthly allowance</h3>
      {usage.data?<><progress max={limit} value={usage.data.used}/><p>{usage.data.used.toLocaleString()} of {limit.toLocaleString()} questions used or reserved this month. Resets on the first of each month (UTC).</p></>:<Waiting resource={usage}/>}
      {owner && plan!=="Workspace" && <form action="/api/stripe/portal" method="post"><button className="btn outline compact">Manage subscription</button></form>}
      {billingError && <p role="alert" className="error">Stripe couldn’t open the billing portal. Please try again.</p>}
    </section>
    {owner && <details className="paper"><summary>Worksheet branding</summary>
      {config.data ? <form className="stack inset" onSubmit={e=>{e.preventDefault();void save(e.currentTarget);}}>
        <label>Organization<input name="name" maxLength={100} defaultValue={config.data.name}/></label>
        <label>Logo URL<input name="logoUrl" type="url" pattern="https://.*" placeholder="https://" defaultValue={config.data.logoUrl}/></label>
        <label>Accent<input type="color" style={{height:52}} name="accent" defaultValue={config.data.accent||"#3156ed"}/></label>
        <label>Footer<input name="footer" maxLength={250} defaultValue={config.data.footer}/></label>
        <button className="btn">Save branding</button>{status && <p className="success" role="status">{status}</p>}
      </form>:<Waiting resource={config}/>}</details>}
    <details className="paper"><summary>Saved presets</summary>
      {!presets.data ? <Waiting resource={presets}/> : presets.data.presets.length ? presets.data.presets.map(p=><div key={p.id} className="entry"><div>{p.name}<small>{p.count} questions</small></div>
        <button onClick={async()=>{if(!confirm("Remove this preset?"))return;try{await request("/api/presets?id="+encodeURIComponent(p.id),undefined,"DELETE");presets.reload();}catch(e){fail(message(e));}}}>Remove</button></div>) : <p className="inset">Save a preset when creating your next set.</p>}
    </details>
    {error && <div className="error" role="alert">{error}</div>}
    <details className="paper" onToggle={e=>show(e.currentTarget.open)}><summary>Generation history</summary>
      {runs.data ? runs.data.runs.length ? runs.data.runs.map(r=><div className="entry" key={r.id}>{r.subsection_id}<small>{prettyDate(r.created_at)} · {r.count} generated · {r.passed} checked</small></div>):<p>No generations yet.</p>:<Waiting resource={runs}/>}</details>
    {pool && <Pool/>}
  </div>;
}
function Pool(){
  const {skills}=useWorkspace();
  const [skill,pick]=useState(skills[0].id);
  const [busy,wait]=useState(false);
  const [status,note]=useState("");
  const levels=useResource<{levels:Record<string,number>}>("/api/bank");
  return <details className="paper"><summary>Admin · Shared question pool</summary><div className="stack inset">
    <label>Skill<select value={skill} onChange={e=>pick(e.target.value)}>{skills.map(s=><option key={s.id} value={s.id}>{s.subsection}</option>)}</select></label>
    <small>Available: {levels.data?.levels[skill]??"—"}</small>
    <button className="btn" disabled={busy} onClick={async()=>{wait(true);try{const result=await request("/api/bank",{subsection_id:skill,count:1});note(result.deposited+" added");levels.reload();}catch(e){note(message(e));}finally{wait(false);}}}>Generate one question</button><div role="status">{status}</div>
  </div></details>;
}
