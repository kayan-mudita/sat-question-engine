"use client";
import { useState } from "react";
import { ArrowRight, BookOpen, Calculator } from "lucide-react";
const samples = [
  { skill: "Linear functions", stem: "A gym charges a one-time fee of $18 plus $12 per class. Which function gives the total cost, in dollars, of taking x classes?", choices: ["C(x) = 18x + 12", "C(x) = 12x + 18", "C(x) = 30x", "C(x) = 12(x + 18)"], answer: 1, why: "The fixed fee is $18. Each of the x classes adds $12, so the total is 12x + 18." },
  { skill: "Transitions", stem: "The two seeds look almost identical. _____ one requires a period of frost to germinate, while the other thrives in warm soil. Which transition best completes the text?", choices: ["For instance,", "Similarly,", "However,", "Therefore,"], answer: 2, why: "The second sentence contrasts the seeds’ different needs with their similar appearance." }
];
export function Sample() {
  const [index, pick] = useState(0);
  const [choice, answer] = useState<number>();
  const q = samples[index];
  return <section className="wrap section sample" id="sample"><div><div className="eyebrow">Sample questions</div>
    <h2>Try a practice question.</h2><p>Choose a subject, then select an answer to see the explanation.</p>
    <div className="segments">{["Math","Reading & Writing"].map((name,i) => <button key={name} aria-pressed={i===index} onClick={() => {pick(i);answer(undefined);}}>{i ? <BookOpen/> : <Calculator/>}{name}</button>)}</div>
    <a href="/signup" className="text-link">Start practicing <ArrowRight/></a></div>
    <article className="paper stack"><b>{q.skill}</b><div>{q.stem}</div>
    {q.choices.map((text,i) => <button key={text} aria-pressed={choice===i} className="choice" onClick={() => answer(i)}><span>{"ABCD"[i]}</span>{text}</button>)}
    {choice!==undefined && <div className="note" role="status"><b>{choice===q.answer ? "Correct!" : "The answer is " + "ABCD"[q.answer] + "."}</b> {q.why}</div>}</article></section>;
}
