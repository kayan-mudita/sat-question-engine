// Highlight positions within one question: character offsets into the rendered
// passage ("p") or question text ("s"), saved as "p12-40,s0-9".
export type Pane="p"|"s";
export type Mark={pane:Pane;start:number;end:number};
export function parseMarks(value:string,text:Record<Pane,string>):Mark[]{
  if(!value)return [];
  if(/^[ps]\d+-\d+(,[ps]\d+-\d+)*$/.test(value))return value.split(",").map(v=>{
    const [start,end]=v.slice(1).split("-").map(Number);
    return {pane:v[0] as Pane,start,end};
  }).filter(m=>m.start<m.end&&m.end<=text[m.pane].length);
  // Attempts saved before offsets were introduced hold the highlighted words.
  const words=value.replace(/\r?\n/g,"");
  for(const pane of ["p","s"] as const){
    const start=text[pane].indexOf(words);
    if(start>=0)return [{pane,start,end:start+words.length}];
  }
  return [];
}
export function addMark(marks:Mark[],mark:Mark){
  if(mark.end<=mark.start)return marks;
  const touching=marks.filter(m=>m.pane===mark.pane&&m.start<=mark.end&&m.end>=mark.start);
  return [...marks.filter(m=>!touching.includes(m)),{pane:mark.pane,
    start:Math.min(mark.start,...touching.map(m=>m.start)),end:Math.max(mark.end,...touching.map(m=>m.end))}];
}
export const removeMark=(marks:Mark[],pane:Pane,at:number)=>
  marks.filter(m=>m.pane!==pane||at<m.start||at>m.end);
