import type {Answer} from './round';

export type GuideRound={answers:(Answer|null)[];notes:number[];queue:number[];demo:boolean};
export const examples=[217,220.5,223].map(frequency=>{
  const pitch=57+12*Math.log2(frequency/220);
  return {pitch,cents:Math.round((pitch-57)*100)};
});
const pitches=[55,59,57,62,60];
export const exampleRound:GuideRound={
  notes:pitches,queue:[],demo:true,
  answers:[4,-7,-24,16,-3].map((cents,i)=>({cents,pitch:pitches[i]+cents/100})),
};
export const exercises=[
  {name:'Single note',notes:[57],copy:'Listen for A3. Wait for the tone to stop, then hum it back.'},
  {name:'Two notes',notes:[55,57],copy:'Sing G3, then move up to A3. Keep both notes at the same volume.'},
  {name:'Three notes',notes:[55,57,59],copy:'Sing all three notes on “ah.” Try to land cleanly on B3 without sliding.'},
];

export function rankedNotes(answers:(Answer|null)[]){
  return answers.flatMap((a,i)=>a?[i]:[]).sort((a,b)=>Math.abs(answers[b]!.cents)-Math.abs(answers[a]!.cents));
}

export function chartLimit(answers:(Answer|null)[]){
  const peak=Math.max(30,...answers.map(a=>Math.abs(a?.cents??0)));
  return [30,50,100,200,500,1200,2400,3600,4800,6000].find(limit=>limit>=peak)??peak;
}
