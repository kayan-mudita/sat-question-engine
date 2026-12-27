"use client";
import { useState } from "react";
import { compileExpr,compileMulti } from "@/lib/mathexpr";
import { Delete } from "lucide-react";

export function Calculator(){
  const [graph,mode]=useState(false);
  const [expression,write]=useState("");
  const [fn,plot]=useState("x^2");
  const [span,scale]=useState(10);
  const formula=graph?fn:expression, set=graph?plot:write;
  const value=compileMulti(expression,[])?.({});
  const result=Number.isFinite(value)?String(Number(value!.toPrecision(12))):"";
  const f=graph?compileExpr(fn):null;
  let path="",join=false;
  if(f)for(let i=0;i<=360;i++){
    const y=180-f((i-180)*span/180)*180/span;
    if(!Number.isFinite(y)||y< -360||y>720){join=false;continue;}
    path+=(join?"L":"M")+i+" "+y.toFixed(2);join=true;
  }
  return <div className="stack calc">
    <button className="btn compact" onClick={()=>window.open("https://www.desmos.com/testing/collegeboard/graphing","_blank","popup,width=740,height=640,noopener,noreferrer")}>Open Desmos graphing calculator ↗</button>
    <small>College Board version · Opens in a new window. If blocked, <a className="underline" href="https://www.desmos.com/testing/collegeboard/graphing" target="_blank" rel="noreferrer">open in a tab</a> or use the tools below.</small>
    <div className="segments"><button aria-pressed={!graph} onClick={()=>mode(false)}>Scientific</button><button aria-pressed={graph} onClick={()=>mode(true)}>Graph</button></div>
    <label>{graph?"y =":"Expression · radians"}<input maxLength={160} value={formula} onChange={e=>set(e.target.value)} placeholder={graph?"2x+1":"sqrt(49) + 3^2"}/></label>
    {graph?<><svg viewBox="0 0 360 360" role="img" aria-label="Graph of the entered function">
      {Array.from({length:11},(_,i)=><path key={i} d={"M0 "+36*i+"h360 M"+36*i+" 0v360"} stroke={i===5?"#111":"#d5dae9"}/>)}
      <path d={path} stroke="#3156ed" strokeWidth="2.5" fill="none"/>
      <text x="6" y="175">{-span}</text><text x="330" y="175">{span}</text><text x="185" y="17">{span}</text>
    </svg><div className="between"><button onClick={()=>scale(Math.max(.125,span/2))}>Zoom in</button><button onClick={()=>scale(Math.min(1000,span*2))}>Zoom out</button></div></>:
      <output aria-live="polite">{expression?result||"Check expression":"0"}</output>}
    <div className="keys">{["sin(","cos(","tan(","sqrt(","^","(",")","pi","abs(","ln(","7","8","9","/","C","4","5","6","*","⌫","1","2","3","-","x","0",".","e","+","="].map(k=>
      <button key={k} disabled={k==="x"&&!graph||k==="="&&graph} aria-label={k==="⌫"?"Backspace":k} onClick={()=>set(k==="C"?"":k==="⌫"?formula.slice(0,-1):k==="="?result||formula:(formula+k).slice(0,160))}>{k==="⌫"?<Delete/>:k}</button>)}</div>
  </div>;
}
