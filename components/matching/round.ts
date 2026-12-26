export const presets = {
  Low:[43,45,47,48,50],
  Mid:[55,57,59,60,62],
  High:[67,69,71,72,74],
};
export const transferKey = 'vt-matching-range';
export type Answer = { pitch:number; cents:number };
export const inTune = (cents:number)=> Math.abs(cents)<=10;
export const deviation = (pitch:number,target:number)=>Math.sign(pitch-target)*Math.round(Math.abs(pitch-target)*100+1e-9)||0;

export function customNotes(low:number, high:number, anchor?:number){
  if(!Number.isInteger(low)||!Number.isInteger(high))return [];
  let lo=Math.max(36,low), hi=Math.min(84,high);
  if(hi-lo<4)return [];
  if(hi-lo>=8 && anchor===undefined){lo+=2;hi-=2}
  const width=Math.min(7,hi-lo);
  const start=Math.max(lo,Math.min(hi-width,Math.round((anchor??(hi+lo)/2)-width/2)));
  const notes=Array.from({length:5},(_,i)=>Math.round(start+width*i/4));
  if(anchor!==undefined && !notes.includes(anchor)){
    const nearest=notes.findIndex(n=>n>anchor);
    if(nearest>0)notes[nearest-1]=anchor;
  }
  return notes;
}

// Randomize among paths with jumps no larger than five semitones.
export function sequence(notes:number[], first?:number){
  const paths:number[][]=[];
  function visit(path:number[]){
    if(path.length===notes.length){paths.push(path);return}
    for(const n of notes){
      if(path.includes(n))continue;
      if(path.length ? Math.abs(n-path[path.length-1])>5 : first!==undefined && n!==first)continue;
      visit([...path,n]);
    }
  }
  visit([]);
  return paths[Math.floor(Math.random()*paths.length)]??notes;
}

export function summary(answers:(Answer|null)[]){
  const errors=answers.flatMap(a=>a?[Math.abs(a.cents)]:[]).sort((a,b)=>a-b);
  const median=errors.length?(errors[Math.floor((errors.length-1)/2)]+errors[Math.floor(errors.length/2)])/2:null;
  const missing=answers.flatMap((a,i)=>a?[]:[i]);
  const missed=answers.flatMap((a,i)=>a&&!inTune(a.cents)?[i]:[]);
  return {median,missing,missed,hits:errors.length-missed.length,
    worst:answers.findIndex(a=>a&&Math.abs(a.cents)===errors.at(-1))};
}
