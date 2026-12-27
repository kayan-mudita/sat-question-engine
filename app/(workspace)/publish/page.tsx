"use client";
import { useState } from "react";
import { useResource, Waiting } from "@/components/Workspace";
import { message, request } from "@/lib/browser";
import { tiers } from "@/lib/difficulty";
export default function Publish(){
  const resource=useResource<{count:number;items?:{tier:string;skill:string}[]}>("/api/catalog");
  const [file,set]=useState<File>();
  const [notice,note]=useState("");
  const [error,fail]=useState("");
  const [busy,wait]=useState(false);
  async function upload(){
    if(!file)return;
    wait(true);note("");fail("");
    try{
      if(file.size>5000000)throw new Error("CSV must be under 5 MB.");
      const result=await request("/api/catalog",{csv:await file.text()});
      note(result.added+" questions imported or updated. Future tests will use the published catalog.");
      resource.reload();
    }catch(e){fail(message(e));}finally{wait(false);}
  }
  return <div className="stack reading"><div className="eyebrow">Editor only</div><h1>Student catalog</h1>
    <p>Approve questions in My sets and export the vetted CSV. Import it here to make those questions available for student drills and tests. Matching IDs update existing questions. In-progress tests keep their original content.</p>
    <div className="paper stack"><label>Vetted CSV<input type="file" accept=".csv" onChange={e=>set(e.target.files?.[0])}/></label>
      <button disabled={!file||busy} className="btn" onClick={upload}>Import and publish</button>
      {notice&&<div role="status" className="success">{notice}</div>}{error&&<div role="alert" className="error">{error}</div>}</div>
    {resource.data ? <article className="paper stack"><h3>{resource.data.count} published questions</h3>{tiers.map(t=><div key={t}>{t} · {resource.data?.items?.filter(i=>i.tier===t).length||0}</div>)}
      <small>Local sample questions are kept separate from this catalog.</small></article>:<Waiting resource={resource}/>}
  </div>;
}
