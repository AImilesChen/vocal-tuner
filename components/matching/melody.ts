// Collect stable plateaus in chronological order. Never snap to the target
// or use knowledge of the expected melody to choose the best matching frames.
type Frame={time:number; pitch:number};
const hold=.30;
const median=(a:number[])=>{
  const sorted=a.slice().sort((a,b)=>a-b);
  return (sorted[Math.floor((a.length-1)/2)]+sorted[Math.floor(a.length/2)])/2;
};

export function sequenceTracker(count:number){
  const pitches:number[]=[];
  let frames:Frame[]=[],lastVoice=-Infinity,release=true;
  return (time:number,pitch:number|null)=>{
    if(time-lastVoice>.12)frames=[];
    if(time-lastVoice>.18)release=true;
    if(pitch===null||!Number.isFinite(pitch)||pitch<32.5||pitch>91.5){
      frames=[];
      return {index:pitches.length,progress:0};
    }
    lastVoice=time;
    const previous=pitches.at(-1);
    if(!release&&previous!==undefined&&Math.abs(pitch-previous)<.65){
      frames=[];
      return {index:pitches.length,progress:0};
    }
    frames.push({time,pitch});
    while(frames.length>1&&time-frames[1].time>=hold)frames.shift();
    const duration=time-frames[0].time;
    if(duration>=hold&&frames.length>=8){
      const values=frames.map(f=>f.pitch);
      const sorted=values.slice().sort((a,b)=>a-b);
      const spread=sorted[Math.floor(.9*values.length)]-sorted[Math.floor(.1*values.length)];
      const edge=Math.ceil(values.length/3);
      const drift=Math.abs(median(values.slice(-edge))-median(values.slice(0,edge)));
      if(spread<=.8&&drift<.40){
        pitches.push(median(values));
        frames=[];release=false;
        if(pitches.length===count)return {index:count-1,progress:1,pitches:pitches.slice()};
        return {index:pitches.length,progress:0};
      }
    }
    return {index:pitches.length,progress:Math.min(.95,duration/hold)};
  };
}

// Use the same whole steps as the piano preview, including at C2/C6.
export function drillNotes(selected:number[],custom:boolean,count:number){
  const root=custom?Math.max(selected[0],Math.min(selected[4]-4,selected[2]-2)):selected[0];
  return count===1?[root+2]:Array.from({length:count},(_,i)=>root+2*i);
}

export function intervalErrors(answers:{cents:number}[]){
  return answers.slice(1).map((a,i)=>a.cents-answers[i].cents);
}

export function keyboard(notes:number[]){
  const start=notes[0]-(notes.length===1?9:7);
  return Array.from({length:22},(_,i)=>start+i)
    .filter(n=>![1,3,6,8,10].includes(n%12)).slice(0,11);
}
