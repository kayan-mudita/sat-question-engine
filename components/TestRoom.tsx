"use client";
import { useEffect,useRef,useState } from "react";
import dynamic from "next/dynamic";
import { Bookmark,Calculator as CalcIcon,ChevronDown,ChevronUp,CircleHelp,EllipsisVertical,GripVertical,Highlighter,Keyboard,LogOut,MapPin,Rows3,Sigma,X } from "lucide-react";
import type { PublicExam, ResponseState } from "@/lib/exam";
import { message, request, type Skill } from "@/lib/browser";
import { RichText } from "./RichText";
import { Report } from "./Report";
import { LineReader,Sheet,useMarks } from "./TestTools";
const Calculator=dynamic(()=>import("./Calculator").then(m=>m.Calculator));
const Figure=dynamic(()=>import("@/lib/figures").then(m=>m.Figure));
const clock=(s:number)=>String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");
const NOTES="Highlights & Notes";
const shortcuts=[["1 – 4","Choose answer A – D"],["N","Next question"],["B","Previous question"],["M","Mark for review"],["X","Turn the cross-out tool on or off"],["H","Open highlights and notes"],["L","Turn the line reader on or off"],["T","Hide or show the timer"]];
const blankResponse:ResponseState={answer:"",marked:false,removed:[],note:"",highlight:""};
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
export function TestRoom({id,name,skills}:{id:string;name:string;skills:Skill[]}){
  const [exam,setExam]=useState<PublicExam>();
  const [index,go]=useState(0),[tool,show]=useState(""),[hidden,hide]=useState(false);
  const [ending,confirm]=useState(false);
  const [review,setReview]=useState(false);
  const [time,tick]=useState(0),[error,fail]=useState(""),[busy,wait]=useState(false);
  const [menu,openMenu]=useState(false),[crossing,cross]=useState(true),[reader,read]=useState(false),[split,resize]=useState(50);
  const menuRef=useRef<HTMLDivElement>(null),keys=useRef<(e:KeyboardEvent)=>void>(()=>{});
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
  useEffect(()=>{
    const press=(e:KeyboardEvent)=>keys.current(e);
    const outside=(e:PointerEvent)=>{if(!menuRef.current?.contains(e.target as Node))openMenu(false);};
    addEventListener("keydown",press);addEventListener("pointerdown",outside);
    return ()=>{removeEventListener("keydown",press);removeEventListener("pointerdown",outside);};
  },[]);
  const r=exam?.active?.responses[index]??blankResponse;
  const marks=useMarks(r.highlight,highlight=>change({highlight}),[exam?.module,index,review,exam?.stage].join());
  function change(patch:Partial<ResponseState>){
    const m=exam?.active;
    if(!m)return;
    const response={...r,...patch};
    pending.current.set(index,{index,response});
    setExam({...exam!,active:{...m,responses:m.responses.map((old,i)=>i===index?response:old)}});
    void save();
  }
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
  keys.current=()=>{};
  if(!exam)return <main className="narrow paper stack">{retry||"Opening test…"}<a href="/learn">Back to practice</a></main>;
  if(exam.results)return <Report exam={exam} skills={skills}/>;
  const seconds=Math.max(0,Math.ceil((exam.deadline-time)/1000));
  if(!exam.active||!seconds)return <main className="gate"><div className="gate-body"><div className="narrow paper stack center">
    <h1>{seconds?"Time for a break":"Saving your module…"}</h1><h2>{clock(seconds)}</h2>
    {seconds>0&&<p>Step away and stretch. Math starts automatically when the timer reaches zero.</p>}{exam.flexible&&exam.stage==="break"&&<button className="btn" disabled={busy} onClick={()=>save(true)}>Resume testing</button>}{retry}</div></div></main>;
  const m=exam.active, math=m.section==="Math", q=m.questions[index], last=index+1===m.questions.length;
  const blank=m.responses.filter(a=>!a.answer).length;
  const low=seconds<=300;
  function jump(n:number){confirm(false);go(n);setReview(false);if(tool==="Questions")show("");window.scrollTo(0,0);}
  const next=()=>last?(setReview(true),show("")):jump(index+1);
  const toggle=(name:string)=>{show(tool===name?"":name);openMenu(false);move({x:0,y:0});};
  const choose=(letter:string)=>change({answer:r.answer===letter?"":letter,removed:r.removed.filter(l=>l!==letter)});
  keys.current=e=>{
    if(e.key==="Escape"){openMenu(false);if(tool==="Questions")show("");return;}
    // Alt/Option keeps shortcuts clear of typing and of screen reader keys.
    if(!e.altKey||e.ctrlKey||e.metaKey||e.repeat||document.querySelector("dialog[open]")||
      e.target instanceof HTMLInputElement&&e.code.startsWith("Digit")||e.target instanceof HTMLTextAreaElement)return;
    const digit=/^Digit([1-4])$/.exec(e.code);
    const action=digit?(!review&&q.format==="MC"?()=>choose("ABCD"[Number(digit[1])-1]):undefined):({
      KeyN:review?undefined:next, KeyB:review?()=>jump(index):index>0?()=>jump(index-1):undefined,
      KeyM:review?undefined:()=>change({marked:!r.marked}), KeyX:()=>cross(!crossing), KeyH:review?undefined:()=>toggle(NOTES),
      KeyL:()=>read(!reader), KeyT:()=>hide(!hidden),
    } as Record<string,(()=>void)|undefined>)[e.code];
    if(action){e.preventDefault();action();}
  };
  const label=exam.mode==="full"?"Section "+(math?2:1)+", Module "+m.number+": "+m.section:m.section+": "+(exam.mode==="check"?"Starting check":exam.mode==="drill"?"Topic drill":"Module "+m.number);
  const grid=<div className="question-grid">{m.responses.map((a,i)=><button key={i} className={a.answer?"filled":""} aria-current={!review&&i===index} aria-label={"Question "+(i+1)+(a.answer?", answered":", unanswered")+(a.marked?", marked for review":"")} onClick={()=>jump(i)}>{!review&&i===index&&<MapPin className="here"/>}{i+1}{a.marked&&<Bookmark className="flagged"/>}</button>)}</div>;
  const legend=<div className="grid-legend"><span><i/>Unanswered</span><span><i className="filled"/>Answered</span><span><Bookmark className="flagged"/>For review</span></div>;
  const figure=q.figure&&<div className="diagram"><Figure spec={q.figure}/></div>;
  const spr=q.format!=="MC",sideFigure=!math&&!!q.figure;
  const side=q.passage||sideFigure?<>{sideFigure&&figure}<div ref={marks.p}>{q.passage&&<RichText>{q.passage}</RichText>}</div>{q.attribution&&<p className="small">{q.attribution}</p>}</>:
    spr?<div className="entry-help"><h2>Entering your answer</h2><ul>
      <li>Type <b>one</b> answer. If you find more than one correct answer, enter just one of them.</li>
      <li>You have room for <b>5 characters</b>, plus a minus sign for a negative answer.</li>
      <li>Too long as a fraction? Enter the decimal. Too long as a decimal? Cut it off or round it at the last space.</li>
      <li>Write a mixed number as an improper fraction or a decimal: 2½ is 5/2 or 2.5.</li>
      <li>Leave out units and symbols such as %, $ and commas.</li></ul>
      <table><thead><tr><th>Answer</th><th>Accepted</th><th>Not accepted</th></tr></thead><tbody>
        <tr><td>2.5</td><td>2.5, 5/2</td><td>2 1/2, 21/2</td></tr><tr><td>5/6</td><td>5/6, .8333, 0.833</td><td>0.83, .83</td></tr><tr><td>−1/4</td><td>-1/4, -.25, -0.25</td><td>1/-4</td></tr></tbody></table></div>:null;
  const submit=()=>save(true);
  return <div className={"testroom "+(tool==="Calculator"?"with-calculator":"")}>
    <header className="exam-bar">
      <div className="exam-title"><h1>{label}</h1><button aria-haspopup="dialog" aria-expanded={tool==="Directions"} onClick={()=>toggle("Directions")}>Directions {tool==="Directions"?<ChevronUp/>:<ChevronDown/>}</button></div>
      <div className="clock">{!hidden||low?<b className={low?"urgent":""}>{clock(seconds)}</b>:<b aria-label="Timer hidden">– –</b>}
        {low?<small role="status">5 min or less</small>:<button aria-label={hidden?"Show timer":"Hide timer"} onClick={()=>hide(!hidden)}>{hidden?"Show":"Hide"}</button>}</div>
      <div className="exam-tools">{math&&<><button aria-pressed={tool==="Calculator"} onClick={()=>toggle("Calculator")}><CalcIcon/>Calculator</button><button aria-pressed={tool==="Reference"} onClick={()=>toggle("Reference")}><Sigma/>Reference</button></>}
        {!review&&<button aria-pressed={tool===NOTES} onMouseDown={e=>e.preventDefault()} onClick={()=>{if(tool!==NOTES&&!window.getSelection()?.isCollapsed)marks.capture();toggle(NOTES);}}><Highlighter/>{NOTES}</button>}
        <div className="exam-more" ref={menuRef}><button aria-expanded={menu} aria-pressed={menu} onClick={()=>openMenu(!menu)}><EllipsisVertical/>More</button>
          {menu&&<div className="exam-menu">
            <button onClick={()=>toggle("Help")}><CircleHelp/>Help</button>
            <button onClick={()=>toggle("Shortcuts")}><Keyboard/>Shortcuts</button>
            <button aria-pressed={reader} onClick={()=>{read(!reader);openMenu(false);}}><Rows3/>{reader?"Turn off line reader":"Line reader"}</button>
            <button disabled={busy||!!error} onClick={()=>location.assign("/learn")}><LogOut/><span>Save and exit<small>The timer keeps running</small></span></button></div>}</div></div>
    </header>{retry}
    <div className="exam-stage"><div className="exam-banner">Setwise {exam.demo?"sample ":""}{exam.mode==="full"?"practice test":exam.mode==="check"?"starting check":"practice drill"}</div>
    {review?<main className="module-review"><div className="center"><h2>Check your work</h2><p>{blank} unanswered · {m.responses.filter(a=>a.marked).length} marked for review. Select a number to return to that question.</p></div>
      {ending&&<div className="note stack" role="alert"><b>Submit this module with {blank} unanswered?</b><p>Blank answers receive no credit. You can’t return to this module. Unused time won’t carry over.</p>
        <div className="row"><button className="btn compact" disabled={busy||!!error} onClick={submit}>Confirm submission</button><button className="btn compact outline" onClick={()=>confirm(false)}>Keep reviewing</button></div></div>}
      {exam.mode==="full"&&!exam.flexible&&<p className="center">Strict timing is on. You can revise answers until time expires. The next part begins automatically.</p>}
      <div className="paper stack"><div className="between"><b>{label}</b>{legend}</div>{grid}</div></main>:
      <main key={exam.module+"-"+index} className={"exam-body "+(side?"split":"")+(spr&&!q.passage?" entry-split":"")} style={{"--split":split+"%"} as React.CSSProperties} onMouseUp={()=>{if(tool===NOTES)marks.capture();}}>
        {side&&<><article className="exam-pane exam-passage" tabIndex={0} aria-label={q.passage||sideFigure?"Passage":"Answer directions"}>{side}</article>
          <div className="exam-divider" role="separator" tabIndex={0} aria-label="Resize columns" aria-orientation="vertical" aria-valuemin={30} aria-valuemax={70} aria-valuenow={Math.round(split)}
            onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);}} onDoubleClick={()=>resize(50)}
            onPointerMove={e=>{if(!e.currentTarget.hasPointerCapture(e.pointerId))return;const box=e.currentTarget.parentElement!.getBoundingClientRect();resize(Math.max(30,Math.min(70,(e.clientX-box.left)/box.width*100)));}}
            onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();resize(v=>Math.max(30,Math.min(70,v+(e.key==="ArrowLeft"?-5:5))));}}}><span><GripVertical/></span></div></>}
        <section className="exam-pane exam-question"><div className="exam-label"><b>{index+1}</b><button aria-pressed={r.marked} onClick={()=>change({marked:!r.marked})}><Bookmark className={r.marked?"flagged":""}/>{r.marked?"Marked for review":"Mark for review"}</button>
            {!spr&&<button className="cross-toggle" aria-pressed={crossing} aria-label="Cross-out tool" title="Cross out answers you think are wrong" onClick={()=>cross(!crossing)}><s>ABC</s></button>}</div>
          {!sideFigure&&figure}
          <div className="exam-stem" ref={marks.s}><RichText>{q.stem}</RichText></div>
          {!spr?<div className="answers">{(["A","B","C","D"] as const).map(letter=>{
            const fig=q.optionFigures?.[letter],removed=r.removed.includes(letter);
            return <div className={"exam-choice "+(crossing?"crossing ":"")+(removed?"eliminated":"")} key={letter}><button aria-pressed={r.answer===letter} className="choice" onClick={()=>choose(letter)}><span>{letter}</span>
              <div>{fig&&<Figure spec={fig}/>}<RichText>{q.options?.[letter]||""}</RichText></div></button>
              {crossing&&<button className="cross" aria-label={(removed?"Restore ":"Cross out ")+letter} onClick={()=>change({removed:removed?r.removed.filter(l=>l!==letter):[...r.removed,letter],answer:r.answer===letter?"":r.answer})}>{removed?"Undo":<s>{letter}</s>}</button>}</div>;
          })}</div>:<div className="entry-answer"><input aria-label="Your answer" value={r.answer} autoComplete="off" onChange={e=>{if(/^-?[0-9./]{0,5}$/.test(e.target.value))change({answer:e.target.value});}}/><p>Answer preview: <span>{r.answer&&<RichText>{r.answer}</RichText>}</span></p></div>}
        </section>
      </main>}
      {reader&&<LineReader close={()=>read(false)}/>}
    </div>
    <footer className="exam-bar">
      <div className="exam-person">{name&&<b>{name}</b>}<small role="status">{busy?"Saving…":error?"Check connection":"Saved"}</small></div>
      <div className="exam-nav">{!review&&<button className="exam-jump" aria-expanded={tool==="Questions"} onClick={()=>toggle("Questions")}>Question {index+1} of {m.questions.length} {tool==="Questions"?<ChevronDown/>:<ChevronUp/>}</button>}
        {tool==="Questions"&&!review&&<div className="exam-jump-panel"><div className="between"><b>{label}</b><button aria-label="Close question list" onClick={()=>show("")}><X/></button></div>{legend}{grid}<button className="btn compact outline" onClick={()=>{setReview(true);show("");}}>Go to review page</button></div>}</div>
      <div className="exam-move">{(review||index>0)&&<button className="btn compact" onClick={()=>jump(review?index:index-1)}>Back</button>}
        {!review&&<button className="btn compact" onClick={next}>Next</button>}
        {review&&exam.mode!=="full"&&<button disabled={busy||!!error} className="btn compact" onClick={submit}>{exam.mode==="check"?(math?"Finish check":"Continue to Math"):"Submit drill"}</button>}
        {review&&exam.mode==="full"&&exam.flexible&&!ending&&<button disabled={busy||!!error} className="btn compact" onClick={()=>confirm(true)}>{exam.module===4?"Submit test":"Submit module"}</button>}</div>
    </footer>
    <aside hidden={!["Calculator","Reference",NOTES].includes(tool)||review&&tool===NOTES} aria-label={tool} className={"tool-window "+(tool==="Calculator"?"on-left":tool===NOTES?"on-floor":"")} style={{transform:"translate("+position.x+"px,"+position.y+"px)"}}>
      <div className="between tool-title" onPointerDown={e=>{if(e.target!==e.currentTarget)return;e.currentTarget.setPointerCapture(e.pointerId);}}
        onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId)){const rect=e.currentTarget.getBoundingClientRect();move(p=>({x:p.x+Math.min(innerWidth-rect.right,Math.max(-rect.left,e.movementX)),y:p.y+Math.min(innerHeight-rect.bottom,Math.max(-rect.top,e.movementY))}));}}}>
        {tool}<button aria-label="Close tool" onClick={()=>show("")}><X/></button></div>
      <div className="tool-body">{math&&<div hidden={tool!=="Calculator"}><Calculator/></div>}
      {tool==="Reference"&&math&&<Reference/>}
      {tool===NOTES&&<div className="stack"><p className="small">Select any text in the passage or question to highlight it. Click a highlight to remove it.</p>
        <div className="row"><button className="btn compact outline touch-only" onMouseDown={e=>e.preventDefault()} onClick={marks.capture}>Highlight selection</button>{r.highlight&&<button className="text-link small" onClick={()=>change({highlight:""})}>Clear highlights</button>}</div>
        <label>Notes for question {index+1}<textarea maxLength={1500} value={r.note} onChange={e=>change({note:e.target.value})}/></label></div>}</div>
    </aside>
    {tool==="Directions"&&<Sheet key="d" title="Directions" close={()=>show("")}>
      <p>{math?"These questions cover algebra, advanced math, problem solving, data analysis, geometry and trigonometry. A calculator and a reference sheet are available for every question.":"Each question tests a reading or writing skill. Read the passage or pair of texts, along with any table or graph, before you answer."}</p>
      <p>{math?"Some questions have four choices with one correct answer. For the others, type a number, decimal or fraction.":"Every question has four choices and one best answer. Rely only on what the passage says."}</p>
      <p>{exam.mode==="full"?"You can move around freely within this module. Once it ends, you can’t return to it.":exam.mode==="check"?"Review each part before continuing. Math follows Reading and Writing.":"When you’re done, open the review page to submit your drill."}</p></Sheet>}
    {tool==="Help"&&<Sheet key="h" title="Help" close={()=>show("")}><h2>Help</h2><dl>
      <dt>Come back to a question</dt><dd>Select Mark for review. A flag appears on its number in the question list at the bottom of the screen.</dd>
      {!spr&&<><dt>Rule out answers</dt><dd>Turn on the ABC button above the question, then select the crossed letter beside a choice. Undo brings it back.</dd></>}
      <dt>Highlight and take notes</dt><dd>Open {NOTES}, then select text. Notes are saved with each question.</dd>
      <dt>Resize the columns</dt><dd>Drag the bar between them. Double-click it to reset.</dd>
      <dt>Follow one line at a time</dt><dd>Turn on the line reader under More and drag it down the page.</dd>
      {math&&<><dt>Calculator angles</dt><dd>The built-in calculator works in radians.</dd></>}</dl></Sheet>}
    {tool==="Shortcuts"&&<Sheet key="k" title="Shortcuts" close={()=>show("")}><h2>Keyboard shortcuts</h2><p>Hold Alt (Option on a Mac) and press:</p><dl className="shortcut-list">{shortcuts.map(([key,does])=><div key={key}><dt><kbd>{key}</kbd></dt><dd>{does}</dd></div>)}</dl></Sheet>}
  </div>;
}
