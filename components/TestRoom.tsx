"use client";
import { useEffect,useRef,useState } from "react";
import dynamic from "next/dynamic";
import { Bookmark,Calculator as CalcIcon,BookOpen,ChevronUp, X, Highlighter, PenLine } from "lucide-react";
import type { PublicExam, ResponseState } from "@/lib/exam";
import { message, request, type Skill } from "@/lib/browser";
import { RichText } from "./RichText";
import { Report } from "./Report";
const Calculator=dynamic(()=>import("./Calculator").then(m=>m.Calculator));
const Figure=dynamic(()=>import("@/lib/figures").then(m=>m.Figure));
const clock=(s:number)=>String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");
function Highlight({text,mark}:{text:string;mark:string}){
  const i=text.indexOf(mark);
  if(!mark||i<0)return <RichText>{text}</RichText>;
  return <><RichText>{text.slice(0,i)}</RichText><mark>{mark}</mark><RichText>{text.slice(i+mark.length)}</RichText></>;
}
function Reference(){
  return <div className="stack"><h3>Math reference</h3>
    <p>Circle · A = πr², C = 2πr</p><p>Rectangle · A = ℓw</p><p>Triangle · A = ½bh</p>
    <p>Right triangle · a² + b² = c²</p><p>45°–45°–90° · 1 : 1 : √2</p><p>30°–60°–90° · 1 : √3 : 2</p>
    <p>Rectangular prism · V = ℓwh</p><p>Cylinder · V = πr²h</p><p>Sphere · V = 4πr³/3</p><p>Cone · V = πr²h/3</p><p>Rectangular pyramid · V = ℓwh/3</p><p>A circle measures 360° or 2π radians. The interior angles of a triangle sum to 180°.</p>
  </div>;
}
function sameResponse(a:ResponseState|undefined,b:ResponseState){
  return !!a && a.answer===b.answer && a.marked===b.marked && a.highlight===b.highlight &&
    a.note===b.note && a.removed.join("")===b.removed.join("");
}
type Change={index:number;response:ResponseState};
export function TestRoom({id,skills}:{id:string;skills:Skill[]}){
  const [exam,setExam]=useState<PublicExam>();
  const [index,go]=useState(0),[tool,show]=useState(""),[hidden,hide]=useState(false);
  const [ending,confirm]=useState(false);
  const [review,setReview]=useState(false);
  const [time,tick]=useState(0),[error,fail]=useState(""),[busy,wait]=useState(false);
  const [position,move]=useState({x:0,y:0});
  const current=useRef<PublicExam|undefined>(undefined);
  const offset=useRef(0),saving=useRef(false),loading=useRef(false);
  const pending=useRef(new Map<number,Change>());
  function apply(next:PublicExam){
    const old=current.current;
    if(old&&old.version>next.version)return;
    if(old?.module!==next.module||old.stage!==next.stage){
      go(0);show("");hide(false);setReview(false);confirm(false);pending.current.clear();
    }
    offset.current=next.now-Date.now();
    tick(next.now);
    if(next.active)for(const [i,c] of pending.current)next.active.responses[i]=c.response;
    current.current=next;setExam(next);
  }
  async function load(){
    if(loading.current||saving.current)return;
    loading.current=true;
    try{apply(await request<PublicExam>("/api/exams?id="+encodeURIComponent(id)));fail("");}
    catch(e){fail(message(e));}finally{loading.current=false;}
  }
  useEffect(()=>{void load();const timer=setInterval(()=>{
    const v=current.current,now=Date.now()+offset.current;
    tick(now);
    if(v&&v.stage!=="complete"&&now>=v.deadline)void load();
  },500);
  return ()=>clearInterval(timer);},[id]);
  async function save(finish=false){
    if(saving.current)return;
    saving.current=true;wait(true);fail("");
    try{
      while(pending.current.size||finish){
        const old=current.current!;
        const next=pending.current.values().next().value;
        const data=await request<PublicExam>("/api/exams",{id,module:old.module,version:old.version,...(next||(old.stage==="break"?{resume:true}:{finish:true}))});
        if(next&&pending.current.get(next.index)===next)pending.current.delete(next.index);
        if(!next)finish=false;
        if(data.module===old.module&&data.stage===old.stage&&next&&!sameResponse(data.active?.responses[next.index],next.response)){
          pending.current.clear();apply(data);fail("This test changed elsewhere. Check your last response.");break;
        }
        apply(data);
        if(data.stage!=="testing"||data.module!==old.module)break;
      }
    }catch(e){fail(message(e));}finally{saving.current=false;wait(false);}
  }
  const retry=error&&<div role="alert" className="error">{error} <button onClick={()=>pending.current.size?save():load()}>Retry</button></div>;
  if(!exam)return <main className="narrow paper stack">{retry||"Opening test…"}<a href="/learn">Back to practice</a></main>;
  if(exam.results)return <Report exam={exam} skills={skills}/>;
  const seconds=Math.max(0,Math.ceil((exam.deadline-time)/1000));
  if(!exam.active||!seconds)return <main className="gate"><div className="gate-body"><div className="narrow paper stack center">
    <h1>{seconds?"Time for a break":"Saving your module…"}</h1><h2>{clock(seconds)}</h2>
    {seconds>0&&<p>Step away and stretch. Math starts automatically when the timer reaches zero.</p>}{exam.flexible&&exam.stage==="break"&&<button className="btn" disabled={busy} onClick={()=>save(true)}>Resume testing</button>}{retry}</div></div></main>;
  const m=exam.active, math=m.section==="Math", q=m.questions[index], r=m.responses[index];
  const blank=m.responses.filter(a=>!a.answer).length;
  function change(patch:Partial<ResponseState>){
    const response={...r,...patch};
    pending.current.set(index,{index,response});
    setExam({...exam!,active:{...m,responses:m.responses.map((old,i)=>i===index?response:old)}});
    void save();
  }
  function jump(n:number){confirm(false);go(n);setReview(false);if(tool!=="Calculator")show("");window.scrollTo(0,0);}
  const toggle=(name:string)=>{show(tool===name?"":name);move({x:0,y:0});};
  const grid=<div className="question-grid">{m.responses.map((a,i)=><button key={i} className={a.answer?"filled":""} aria-current={i===index} aria-label={"Question "+(i+1)+(a.answer?", answered":", blank")+(a.marked?", marked":"")} onClick={()=>jump(i)}>{i+1}{a.marked&&<Bookmark fill="#f6b63e"/>}</button>)}</div>;
  return <div className="testroom">
    <header className="exam-bar">
      <div><b>{exam.mode==="full"?"Section "+(math?2:1)+", Module "+m.number+" · "+m.section:m.section+" · "+(exam.mode==="check"?"Starting check":exam.mode==="drill"?"Topic drill":"Module "+m.number)}</b><br/><button className="text-link small" onClick={()=>toggle("Directions")}>Directions</button></div>
      <div className="clock">{(!hidden||seconds<=300)&&<b className={seconds<=300?"urgent":""}>{clock(seconds)}</b>}
        {seconds>300?<button onClick={()=>hide(!hidden)}>{hidden?"Show timer":"Hide timer"}</button>:<small role="status">5 min or less</small>}</div>
      <div className="row exam-tools">{math?<><button onClick={()=>toggle("Calculator")}><CalcIcon/>Calculator</button><button onClick={()=>toggle("Reference")}><BookOpen/>Reference</button></>:
        <button onMouseDown={e=>e.preventDefault()} onClick={()=>change({highlight:r.highlight?"":window.getSelection()?.toString().slice(0,1500)||""})}><Highlighter/>{r.highlight?"Clear":"Highlight"}</button>}
        <button onClick={()=>toggle("Notes")}><PenLine/>Notes</button></div>
    </header>{retry}
    {review?<main className="reading paper stack module-review"><h2>Review this module</h2><p>{blank} unanswered · {m.responses.filter(a=>a.marked).length} marked for review</p>{grid}
      {exam.mode!=="full"?<button className="btn" disabled={busy||!!error} onClick={()=>save(true)}>{exam.mode==="check"?(math?"Finish check":"Continue to Math"):"Submit drill"}</button>:exam.flexible?<div className="stack">
          {ending?<div className="note stack" role="alert"><b>Submit this module with {blank} unanswered?</b><p>Blank answers receive no credit. You can’t return to this module. Unused time won’t carry over.</p>
            <div className="row"><button onClick={()=>confirm(false)}>Keep reviewing</button><button className="btn" disabled={busy||!!error} onClick={()=>save(true)}>Confirm submission</button></div></div>:
          <button className="btn" disabled={busy||!!error} onClick={()=>confirm(true)}>{exam.module===4?"Submit test":"Submit module"}</button>}
        </div>:<p>Strict timing is on. You can revise answers until time expires. The next part begins automatically.</p>}</main>:
      <main key={exam.module+"-"+index} className={"exam-body "+(q.passage?"split":"")}>
        {q.passage&&<article className="exam-passage"><Highlight text={q.passage} mark={r.highlight}/>{q.attribution&&<p className="small">{q.attribution}</p>}</article>}
        <section className="stack"><div className="exam-label"><span>{index+1}</span><button className="plain" aria-pressed={r.marked} onClick={()=>change({marked:!r.marked})}><Bookmark fill={r.marked?"#f6b63e":"none"}/>{r.marked?"Marked for review":"Mark for review"}</button></div>
          {q.figure&&<div className="diagram"><Figure spec={q.figure}/></div>}
          <div className="exam-stem"><Highlight text={q.stem} mark={r.highlight}/></div>
          {q.format==="MC"?<div className="answers">{(["A","B","C","D"] as const).map(letter=>{
            const fig=q.optionFigures?.[letter],removed=r.removed.includes(letter);
            return <div className="exam-choice" key={letter}><button aria-pressed={r.answer===letter} className={"choice "+(removed?"eliminated":"")} onClick={()=>change({answer:r.answer===letter?"":letter,removed:r.removed.filter(l=>l!==letter)})}><span>{letter}</span>
              <div>{fig&&<Figure spec={fig}/>}<RichText>{q.options?.[letter]||""}</RichText></div></button>
              <button aria-label={(removed?"Restore ":"Eliminate ")+letter} onClick={()=>change({removed:removed?r.removed.filter(l=>l!==letter):[...r.removed,letter],answer:r.answer===letter?"":r.answer})}>{removed?"Undo":<s>{letter}</s>}</button></div>;
          })}</div>:<label>Student-produced response<input value={r.answer} autoComplete="off" onChange={e=>{if(/^-?[0-9./]{0,5}$/.test(e.target.value))change({answer:e.target.value});}}/><small>Enter a number, decimal, or fraction. Up to five characters plus a minus sign.</small></label>}
        </section>
      </main>}
    <footer className="exam-bar">
      <small role="status">{busy?"Saving…":error?"Check connection":"Saved"} · {exam.demo?"Sample":"Practice"}</small>
      <button className="btn compact" onClick={()=>toggle("Questions")}>Question {index+1} of {m.questions.length} <ChevronUp/></button>
      <div className="row">{(review||index>0)&&<button className="btn compact outline" onClick={()=>jump(review?index:index-1)}>Back</button>}
        {!review&&<button className="btn compact" onClick={()=>index+1===m.questions.length?setReview(true):jump(index+1)}>{index+1===m.questions.length?"Review":"Next"}</button>}
        {review&&exam.mode!=="full"&&<button disabled={busy||!!error} className="btn compact" onClick={()=>save(true)}>{exam.mode==="check"?(math?"Finish":"Continue"):"Submit"}</button>}</div>
    </footer>
    <aside hidden={!tool} className="paper tool-window" style={{transform:"translate("+position.x+"px,"+position.y+"px)"}}>
      <div className="between tool-title" onPointerDown={e=>{if(e.target!==e.currentTarget)return;e.currentTarget.setPointerCapture(e.pointerId);}}
        onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId)){const rect=e.currentTarget.getBoundingClientRect();move(p=>({x:p.x+Math.min(innerWidth-rect.right,Math.max(-rect.left,e.movementX)),y:p.y+Math.min(innerHeight-rect.bottom,Math.max(-rect.top,e.movementY))}));}}}>
        {tool}<button aria-label="Close tool" onClick={()=>show("")}><X/></button></div>
      {math&&<div hidden={tool!=="Calculator"}><Calculator/></div>}
      {tool==="Reference"&&math&&<Reference/>}
      {tool==="Questions"&&<div className="stack"><p>Filled numbers are answered. Flags mark questions for review.</p>{grid}<button className="btn" onClick={()=>{setReview(true);show("");}}>Review module</button></div>}
      {tool==="Notes"&&<label>Notes for question {index+1}<textarea maxLength={1500} value={r.note} onChange={e=>change({note:e.target.value})}/></label>}
      {tool==="Directions"&&<div className="stack"><h3>{m.section}</h3>
        <p>{math?"Select one answer or enter a decimal, integer or fraction. You may use the calculator and reference sheet throughout Math.":"Read each passage or pair of passages, then choose the best of four answers. Use only the information provided."}</p>
        <p>Mark for review flags a question in the navigator. Select the question number below to revisit it. Notes and your response are saved per question.</p><p>Choose the best answer. {math?"For free response, enter a number or fraction. The calculator uses radians.":"Select passage text and click Highlight to mark it."} Use the crossed letters to eliminate options. Use the question menu to revisit items in this module. {exam.mode==="full"?"You cannot return after time expires.":exam.mode==="check"?"Review each part before continuing. Math follows Reading and Writing.":"Use Review module to submit your drill."}</p></div>}
    </aside>
  </div>;
}
