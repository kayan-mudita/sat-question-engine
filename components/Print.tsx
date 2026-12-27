"use client";
import {useState} from "react";
export function Print(){
  const [busy,wait]=useState(false);
  const [error,fail]=useState("");
  async function print(){
    wait(true);fail("");
    for(let i=0;i<100 && document.querySelector(".diagram [role=status]");i++) await new Promise(r=>setTimeout(r,100));
    if(document.querySelector(".diagram [role=status]"))fail("Diagrams are still loading. Try printing again.");
    else {await document.fonts.ready; window.print();}
    wait(false);
  }
  return <><button className="btn compact" disabled={busy} onClick={print}>{busy?"Preparing…":"Print / Save PDF"}</button>{error && <span role="alert">{error}</span>}</>;
}
