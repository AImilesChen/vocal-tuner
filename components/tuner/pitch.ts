import { PitchDetector } from 'pitchy';
export const names=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
export const targets:Record<string,number>={A3:57,A4:69,C4:60};
export type Sample={t:number,m:number|null};
export type Trace={points:Sample[],duration:number,target:string};
export function note(m:number){const n=Math.round(m);return names[(n%12+12)%12]+(Math.floor(n/12)-1)}
export function cents(m:number,target:string){return Math.round(100*(m-(targets[target]??Math.round(m))))}
export const hz=(m:number)=>440*Math.pow(2,(m-69)/12);
export function makeDetector(n=2048){const detector=PitchDetector.forFloat32Array(n);return (data:Float32Array,rate:number)=>{let sum=0;for(const v of data)sum+=v*v;if(sum/data.length<0.000012)return null;const [f,clarity]=detector.findPitch(data,rate);return clarity>=0.9&&f>=55&&f<=1600?69+12*Math.log2(f/440):null}}
export function finishTrace(points:Sample[],target:string):Trace {const first=points.findIndex(p=>p.m!==null);const start=first<0?0:points[first].t;const trimmed=points.slice(Math.max(0,first)).map(p=>({...p,t:p.t-start}));return {points:trimmed,target,duration:trimmed.at(-1)?.t??0}}
