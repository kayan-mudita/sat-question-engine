"use client";
import { useEffect,useLayoutEffect,useRef,useState,type ReactNode,type RefObject } from "react";
import { GripHorizontal } from "lucide-react";
import { addMark,parseMarks,removeMark,type Mark,type Pane } from "@/lib/marks";

// Drops down from the test header. The native dialog traps focus and handles Escape.
export function Sheet({title,close,children}:{title:string;close:()=>void;children:ReactNode}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const d=ref.current;if(d&&!d.open)d.showModal();},[]);
  return <dialog ref={ref} className="exam-sheet" aria-label={title} onClose={close} onClick={e=>{if(e.target===e.currentTarget)close();}}>
    <div className="exam-sheet-body"><div className="exam-sheet-text">{children}</div>
      <button autoFocus className="btn" onClick={close}>Close</button></div></dialog>;
}

export function LineReader({close}:{close:()=>void}){
  const ref=useRef<HTMLDivElement>(null);
  const [top,place]=useState(90);
  function shift(by:number){
    const room=(ref.current?.parentElement?.clientHeight??600)-(ref.current?.offsetHeight??0);
    place(y=>Math.max(0,Math.min(room,y+by)));
  }
  return <div className="line-reader" ref={ref} style={{top}}>
    <button aria-label="Move line reader. Drag, or use the up and down arrow keys." onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))shift(e.movementY);}}
      onKeyDown={e=>{if(e.key==="ArrowUp"||e.key==="ArrowDown"){e.preventDefault();shift(e.key==="ArrowUp"?-16:16);}if(e.key==="Escape")close();}}><GripHorizontal/></button></div>;
}

type Panes=Record<Pane,RefObject<HTMLDivElement|null>>;
// Highlights are painted with the CSS Custom Highlight API, so rendered math and
// underlined passages never have to be split apart.
export function useMarks(value:string,change:(value:string)=>void,scope:string){
  const p=useRef<HTMLDivElement>(null),s=useRef<HTMLDivElement>(null);
  const panes:Panes={p,s};
  const read=()=>parseMarks(value,{p:p.current?.textContent||"",s:s.current?.textContent||""});
  useLayoutEffect(()=>{
    if(!("highlights" in CSS))return;
    const ranges=read().flatMap(m=>rangeFor(panes[m.pane].current,m)??[]);
    CSS.highlights.set("exam-mark",new Highlight(...ranges));
    return ()=>{CSS.highlights.delete("exam-mark");};
  },[value,scope]);
  function capture(){
    const sel=window.getSelection();
    if(!sel?.rangeCount)return;
    const range=sel.getRangeAt(0);
    let marks=read();
    for(const pane of ["p","s"] as const){
      const box=panes[pane].current;
      if(!box||!range.intersectsNode(box))continue;
      const at=(node:Node,offset:number)=>{const r=document.createRange();r.selectNodeContents(box);r.setEnd(node,offset);return r.toString().length;};
      const start=box.contains(range.startContainer)?at(range.startContainer,range.startOffset):0;
      const end=box.contains(range.endContainer)?at(range.endContainer,range.endOffset):(box.textContent||"").length;
      // A click inside an existing highlight removes it.
      marks=range.collapsed?removeMark(marks,pane,start):addMark(marks,{pane,start,end});
    }
    const next=marks.map(m=>m.pane+m.start+"-"+m.end).join(",");
    if(next!==value&&next.length<=1500)change(next);
    if(!range.collapsed)sel.removeAllRanges();
  }
  return {p,s,capture};
}
function rangeFor(box:HTMLElement|null,{start,end}:Mark){
  if(!box)return;
  const range=document.createRange(),walk=document.createTreeWalker(box,NodeFilter.SHOW_TEXT);
  let seen=0,open=false;
  while(walk.nextNode()){
    const node=walk.currentNode as Text,next=seen+node.length;
    if(!open&&start<next){range.setStart(node,start-seen);open=true;}
    if(open&&end<=next){range.setEnd(node,end-seen);return range;}
    seen=next;
  }
}
