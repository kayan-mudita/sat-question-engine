"use client";
import { useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, Calculator, Check, Copy, Link2, Plus, Printer, Trash2 } from "lucide-react";
import { message, prettyDate, request } from "@/lib/browser";
import type { Bank } from "@/lib/store";
import type { Item } from "@/lib/specpack";
import { matchesQuery } from "@/lib/constraints";
import { studentReady } from "@/lib/item-validation";
import { useResource, useWorkspace, Waiting } from "./Workspace";
import { Approve, useApproval } from "./Vetting";
import { Review } from "./Question";

export function Library({id,saved}:{id?:string;saved:boolean}){
  const {skills}=useWorkspace();
  const sets=useResource<{banks:Bank[]}>(id?"":"/api/banks");
  const detail=useResource<{bank:Bank}>(id?"/api/banks/"+encodeURIComponent(id):"");
  const [keyword,search]=useState("");
  const [skill,pick]=useState("");
  const [tier,level]=useState<Item["tier"]|"">("");
  const [format,kind]=useState<Item["format"]|"">("");
  const [figure,requireFigure]=useState(false);
  if(id) return detail.data ? <SetView bank={detail.data.bank} saved={saved}/> : <Waiting resource={detail}/>;
  const filtered=sets.data?.banks.filter(b=>b.items.some(q=>(!skill || (q.subsection_id || b.subsection_id)===skill) &&
    matchesQuery(q,{keyword:b.name.toLowerCase().includes(keyword.toLowerCase())?"":keyword,tiers:tier?[tier]:undefined,formats:format?[format]:undefined,figure:figure?"required":undefined})));
  return <div className="stack spacious">
    <header className="between"><h1>My sets</h1><a className="btn compact" href="/generate"><Plus/>New set</a></header>
    <div className="stack"><input type="search" aria-label="Search sets" placeholder="Search names, questions, and passages" value={keyword} onChange={e=>search(e.target.value)}/>
    <details><summary>Filter questions</summary><div className="row inset">
      <select className="fit" aria-label="Filter by skill" value={skill} onChange={e=>pick(e.target.value)}><option value="">All skills</option>{skills.map(s=><option key={s.id} value={s.id}>{s.subsection}</option>)}</select>
      <select className="fit" aria-label="Difficulty" value={tier} onChange={e=>level(e.target.value as typeof tier)}><option value="">Any difficulty</option><option>Easy</option><option>Medium</option><option>Hard</option></select>
      <select className="fit" aria-label="Format" value={format} onChange={e=>kind(e.target.value as typeof format)}><option value="">Any format</option><option value="MC">Multiple choice</option><option value="SPR">Free response</option></select>
      <label className="row"><input type="checkbox" checked={figure} onChange={e=>requireFigure(e.target.checked)}/>With figures</label>
    </div></details></div>
    {!filtered ? <Waiting resource={sets}/> : filtered.length ? <div className="paper listing">{filtered.map(b=>
      <a className="entry" href={"/library?id="+b.id} key={b.id}><span className="tile tone1">{b.subsection_id.startsWith("rw-")?<BookOpen/>:<Calculator/>}</span>
      <div><b>{b.name}</b><small>{b.items.length} question{b.items.length!==1?"s":""} · {prettyDate(b.created_at)}</small></div><ArrowRight/></a>)}</div> :
      <div className="paper stack"><h3>{sets.data?.banks.length?"No matching sets":"Create your first set"}</h3>
        <p>{sets.data?.banks.length?"Try another skill or search term.":"Save a set here to print, share a quiz, or export the questions."}</p><a className="text-link" href="/generate">Create a set <ArrowRight/></a></div>}
  </div>;
}
function SetView({bank,saved}:{bank:Bank;saved:boolean}){
  const {profile}=useWorkspace();
  const [url,setUrl]=useState("");
  const [copied,copy]=useState(false);
  const [error,fail]=useState("");
  const [edition,choose]=useState("student");
  const [editing,edit]=useState(false);
  const [draft,set]=useState(bank.items);
  const [name,rename]=useState(bank.name);
  const [locked,lock]=useState(false);
  const audit=useApproval(bank);
  const print=profile?.delivery==="print";
  const failed=bank.items.some(q=>q.qa?.verification==="failed");
  const waiting=bank.items.filter(q=>!studentReady(q)).length;
  const unconfirmed=bank.items.filter(q=>q.qa?.verification!=="confirmed").length;
  async function action(fn:()=>Promise<void>){
    lock(true);fail("");
    try{await fn();}catch(e){fail(message(e));}finally{lock(false);}
  }
  async function save(){
    if(!confirm("Save these changes? Existing quiz links will expire."))return;
    await request("/api/banks",{...bank,items:draft,name:name.trim()});
    location.assign("/library?id="+bank.id+"&saved=1");
  }
  async function recheck(){
    await request("/api/banks",{...bank,recheck:true},"POST",undefined,crypto.randomUUID());
    location.assign("/library?id="+bank.id);
  }
  async function remove(){
    if(!confirm("Delete this set and disable its quiz links? This can’t be undone."))return;
    await request("/api/banks?id="+bank.id,undefined,"DELETE");location.assign("/library");
  }
  async function share(){
    const data=await request("/api/assignments",{bank_id:bank.id});
    setUrl(location.origin+data.url);copy(false);
  }
  return <div className="reading stack">
    <a className="text-link" href="/library"><ArrowLeft/> My sets</a>
    {saved && !editing && <div className="success" role="status">Set saved. Review the questions below before sharing.</div>}
    {editing ? <><label>Set name<input value={name} maxLength={150} onChange={e=>rename(e.target.value)}/></label>
      <div className="row"><button className="btn" disabled={locked||!name.trim()} onClick={()=>action(save)}>Save changes</button>
      <button disabled={locked} onClick={()=>{edit(false);set(bank.items);rename(bank.name);}}>Cancel</button></div></> :
    <><h1>{bank.name}</h1><div className="between"><small>{bank.items.length} question{bank.items.length!==1?"s":""} · {prettyDate(bank.created_at)}</small>
      <div className="row"><button onClick={()=>edit(true)}>Edit set</button><button className="plain" disabled={locked} onClick={()=>action(remove)}><Trash2/>Delete</button></div></div>
      {unconfirmed>0 && <div className={failed?"error":"note"}>{failed?"One or more answers failed checks. Correct them before sharing.":unconfirmed===1?"One answer hasn't been confirmed. Recheck or remove it before sharing.":unconfirmed+" answers haven't been confirmed. Recheck or remove them before sharing."}
        {!failed&&waiting>0&&<> <button disabled={locked} onClick={()=>action(recheck)}>Recheck answers</button></>}</div>}
      {audit.summary}<section className="paper stack">
        <div className="row"><button disabled={waiting>0||locked} className={print?"btn outline":"btn"} onClick={()=>action(share)}><Link2/>Create quiz link</button>
          {waiting===0&&<a className={print?"btn":"btn outline"} href={"/worksheet?bank="+bank.id}><Printer/>Print worksheet</a>}</div>
        {url && <><label>Anyone with this link can practice for seven days<input readOnly value={url} onFocus={e=>e.target.select()}/></label>
          <button className="text-link" onClick={()=>action(async()=>{await navigator.clipboard.writeText(url);copy(true);})}>{copied?<Check/>:<Copy/>}{copied?"Link copied":"Copy quiz link"}</button></>}
        <details><summary>Download spreadsheet</summary><div className="row inset">
          <select className="fit" aria-label="Export edition" value={edition} onChange={e=>choose(e.target.value)}><option value="student">Student · no answers</option><option value="teacher">Teacher · answers</option></select>
          {["xlsx","csv"].map(f=><a key={f} className="text-link" href={"/api/export?id="+bank.id+"&format="+f+"&edition="+edition}>{f.toUpperCase()}</a>)}</div>
          <small>Figures export as data. Use Print worksheet for rendered diagrams.</small></details>
      </section></>}
    {error && <div role="alert" className="error">{error}</div>}
    <Review items={draft} update={editing?set:undefined} lock={lock} approval={editing?undefined:(item)=><Approve item={item} audit={audit}/>}/>
  </div>;
}
