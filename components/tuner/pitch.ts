import { PitchDetector } from 'pitchy';
export const names=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
export const targets:Record<string,number>=Object.fromEntries(Array.from({length:49},(_,i)=>[note(36+i),36+i]));
export type Sample={t:number,m:number|null};
export type Trace={points:Sample[],duration:number,target:string};
export function note(m:number){const n=Math.round(m);return names[(n%12+12)%12]+(Math.floor(n/12)-1)}
export function cents(m:number,target:string){const delta=Math.round(100*(m-(targets[target]??Math.round(m))));return delta===0?0:delta}
export const hz=(m:number)=>440*Math.pow(2,(m-69)/12);
export function makeDetector(n=2048, minHz=55){const detector=PitchDetector.forFloat32Array(n);return (data:Float32Array,rate:number)=>{let sum=0;for(const v of data)sum+=v*v;if(sum/data.length<0.000012)return null;const [f,clarity]=detector.findPitch(data,rate);return clarity>=0.9&&f>=minHz&&f<=1600?69+12*Math.log2(f/440):null}}
export function finishTrace(points:Sample[],target:string):Trace {const first=points.findIndex(p=>p.m!==null);const start=first<0?0:points[first].t;const trimmed=(first<0?[]:points.slice(first)).map(p=>({...p,t:p.t-start}));return {points:trimmed,target,duration:trimmed.at(-1)?.t??0}}

// Use the closing voiced sound, not the average pitch of an entire melody.
export function ending(points:Sample[]){
  let i=points.length-1;
  while(i>=0 && points[i].m===null)i--;
  if(i<0)return null;
  const end=points[i].t, values:number[]=[];
  for(;i>=0 && end-points[i].t<=0.3;i--){
    const value=points[i].m;
    if(value===null)break;
    values.push(value);
  }
  values.sort((a,b)=>a-b);
  const mid=Math.floor(values.length/2);
  return values.length%2?values[mid]:(values[mid-1]+values[mid])/2;
}
