"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { ArrowDown, ArrowUp, Pencil, Trash2 } from "lucide-react";
import type { Item } from "@/lib/specpack";
import { RichText } from "./RichText";
import { message, request } from "@/lib/browser";
const Figure = dynamic(()=>import("@/lib/figures").then(m=>m.Figure),{loading:()=><span role="status">Loading diagram…</span>});
type Content = Omit<Item,"key">;
const letters = ["A","B","C","D"] as const;
export function Question({item,answer,select}:{item:Content;answer?:string;select?:(v:string)=>void}){
  return <div className="question stack">
    {item.passage && <div className="passage"><RichText>{item.passage}</RichText>{item.attribution && <small>{item.attribution}</small>}</div>}
    {item.figure && <div className="diagram"><Figure spec={item.figure}/></div>}
    <RichText>{item.stem}</RichText>
    {item.format==="MC" ? <div className="answers">{letters.map(letter=>{
      const figure=item.optionFigures?.[letter];
      const content=<><span>{letter}</span><div>{figure && <div className="diagram"><Figure spec={figure}/></div>}<RichText>{item.options?.[letter] || ""}</RichText></div></>;
      return select ? <button className="choice" key={letter} onClick={()=>select(letter)} aria-pressed={answer===letter}>{content}</button> :
        <div key={letter} className="choice" aria-current={answer===letter}>{content}</div>;
    })}</div> : select ? <label>Your answer<input value={answer||""} maxLength={1000} onChange={e=>select(e.target.value)} autoComplete="off" placeholder="Enter a number or fraction"/></label> : <div>Answer: {answer || "________________"}</div>}
  </div>;
}
export function Solution({item}:{item:Pick<Item,"key"|"rationale">}){
  return <div className="note"><b>Answer: <RichText>{String(item.key)}</RichText></b>
    {item.rationale && <div><RichText>{item.rationale}</RichText></div>}</div>;
}
function Edit({item,save,cancel}:{item:Item;save:(item:Item)=>void;cancel:()=>void}){
  const [draft,set]=useState(item);
  return <form className="stack" onSubmit={e=>{e.preventDefault();save({...draft,qa:undefined});}}>
    {item.passage && <label>Passage<textarea required value={draft.passage} onChange={e=>set({...draft,passage:e.target.value})}/></label>}
    <label>Question<textarea required minLength={5} value={draft.stem} onChange={e=>set({...draft,stem:e.target.value})}/></label>
    {item.format==="MC" ? <>{letters.map(k=><label key={k}>{k}<input required value={draft.options?.[k] || ""} onChange={e=>set({...draft,options:{...draft.options,[k]:e.target.value}})}/></label>)}
      <label>Correct answer<select value={draft.key} onChange={e=>set({...draft,key:e.target.value})}>{letters.map(k=><option key={k}>{k}</option>)}</select></label></> :
      <><label>Answer<input required value={draft.key} onChange={e=>set({...draft,key:e.target.value,spr_accepted_forms:""})}/></label>
      <label>Other accepted forms, separated by commas<input value={draft.spr_accepted_forms || ""} onChange={e=>set({...draft,spr_accepted_forms:e.target.value})}/></label></>}
    <label>Explanation<textarea value={draft.rationale||""} onChange={e=>set({...draft,rationale:e.target.value})}/></label>
    <div className="row"><button className="btn compact">Apply edits</button><button type="button" onClick={cancel}>Cancel</button></div>
  </form>;
}
export function Review({items,update,lock,approval}:{approval?:(item:Item)=>React.ReactNode;items:Item[];update?:(items:Item[])=>void;lock?:(busy:boolean)=>void}){
  const [editing,edit]=useState("");
  const [pending,wait]=useState("");
  const [error,fail]=useState("");
  const disabled=!!editing || !!pending;
  function replace(i:number,item:Item){update?.(items.map((v,n)=>n===i?item:v));edit("");lock?.(false);}
  function move(i:number,by:number){const next=[...items];next.splice(i+by,0,...next.splice(i,1));update?.(next);}
  async function variant(i:number,nudge:string){
    const item=items[i];wait(item.item_id);fail("");lock?.(true);
    try{
      const data=await request("/api/generate/item",{like:item,subsection_id:item.subsection_id,nudge},"POST",undefined,crypto.randomUUID());
      replace(i,data.item);
    }catch(e){fail(message(e));}
    finally{wait("");lock?.(false);}
  }
  return <>{items.map((item,i)=><article className="paper stack" key={item.item_id}>
    <div className="between"><b>Question {i+1} · {item.tier}</b>
      <span className={item.qa?.verification==="confirmed"?"checked":"flag"}>{item.qa?.verification==="confirmed"?"Answer checked":item.qa?.verification==="failed"?"Check failed":"Review answer"}</span></div>
    {editing===item.item_id ? <Edit item={item} save={t=>replace(i,t)} cancel={()=>{edit("");lock?.(false);}}/> : <>
      <Question item={item}/><Solution item={item}/>
      {item.qa?.verify_notes?.length ? <details><summary>Review notes</summary>{item.qa.verify_notes.map((line,n)=><p key={n}>{line}</p>)}</details> : null}
      {approval?.(item)}{update && <div className="between tools">
        <button disabled={disabled} onClick={()=>{edit(item.item_id);lock?.(true);}}><Pencil/> Edit</button>
        <select aria-label={"Replace question "+(i+1)} disabled={disabled} value="" onChange={e=>variant(i,e.target.value)}>
          <option disabled value="">{pending===item.item_id?"Generating…":"Replace…"}</option><option value="variant">Similar question</option><option value="harder">Hard question</option><option value="easier">Easy question</option>
        </select>
        <button aria-label="Move up" disabled={disabled || i===0} onClick={()=>move(i,-1)}><ArrowUp/></button>
        <button aria-label="Move down" disabled={disabled || i===items.length-1} onClick={()=>move(i,1)}><ArrowDown/></button>
        <button aria-label="Remove question" disabled={disabled || items.length===1} onClick={()=>update(items.filter((_,n)=>n!==i))}><Trash2/></button>
      </div>}</>}
  </article>)}{error && <div role="alert" className="error">{error}</div>}</>;
}
