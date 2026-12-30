import { editorSession } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import { getBank } from "@/lib/store";
import { studentReady, validId } from "@/lib/item-validation";
import { getOrgConfig } from "@/lib/orgconfig";
import { Question, Solution } from "@/components/Question";
import { Print } from "@/components/Print";
export const metadata={title:"Worksheet"};
export default async function Worksheet({searchParams}:{searchParams:Promise<{bank?:string;edition?:string}>}){
  const s=await editorSession();
  if(!s)redirect("/login");
  const {bank:id,edition}=await searchParams;
  if(!validId(id))notFound();
  const bank=await getBank(s.org,id);
  if(!bank)notFound();
  const config=await getOrgConfig(s.org);
  const teacher=edition==="teacher";
  if(!teacher&&!bank.items.every(studentReady))return <main className="reading stack"><a href={"/library?id="+id}>Back to set</a>
    <div className="note">Some questions haven&apos;t been confirmed. Recheck or remove them before printing a student copy.</div></main>;
  return <main className="reading worksheet stack">
    <div className="between no-print"><a href={"/library?id="+id}>Back to set</a>
      <a className="text-link" href={"/worksheet?bank="+id+"&edition="+(teacher?"student":"teacher")}>{teacher?"Student copy":"Teacher key"}</a>
      <Print/></div>
    <header className="stack" style={{borderTop:"4px solid "+(config.accent||"#3156ed")}}>
      {config.logoUrl?.startsWith("https://") && <img width="100" alt="" src={config.logoUrl}/>}
      <b>{config.name||"SAT practice"} · {teacher?"Teacher key":"Student copy"}</b><h1>{bank.name}</h1>
      {!teacher && <p>Name __________________________ &nbsp; Date ____________</p>}
    </header>
    {bank.items.map((q,i)=><article key={q.item_id} className="stack"><b>{i+1}.</b><Question item={q}/>{teacher && <Solution item={q}/>}</article>)}
    <small>{config.footer}</small></main>;
}
