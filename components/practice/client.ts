import type {Answer} from '../matching/round';
import type {Trace} from '../tuner/pitch';

export type Pair=[Trace,Trace];
type Packed={points:[number,number|null][];target:string};
export type Score={v:1;range:string;notes:number[];answers:Answer[];first?:Answer[]};
export type RecordItem={score?:Score;id:string;name:string;created:number;seconds:number;takes:Packed[]};
export function pack(t:Trace):Packed{
  return {target:t.target,points:t.points.map(({t,m})=>[Math.round(t*1000),m===null?null:Math.round(m*100)])};
}
export function unpack(t:Packed):Trace{
  const points=t.points.map(([ms,m])=>({t:ms/1000,m:m===null?null:m/100}));
  return {target:t.target,points,duration:points.at(-1)?.t??0};
}
export const label=(target:string)=>target==='nearest'?'Free singing':target;
export const detailPath=(id:string)=>'/history/'+id+'/';
export const dateLabel=(date:number)=>new Date(date).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
export const timeLabel=(date:number)=>new Date(date).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
export const duration=(s:number)=>s<60?Math.max(.1,+s.toFixed(1))+' s':Math.floor(s/60)+'m '+Math.floor(s%60)+'s';

const messages:Record<string,string>={
  sign_in_required:'Sign in again to continue.',account_changed:'Account changed. Reopen this page.',
  pro_required:'Saving requires Pro access.',monthly_limit:'Monthly save limit reached. Check My account for the reset date.',
  storage_full:'Your library is full. Delete a saved practice to make room.',
  invalid_name:'Enter a practice name of up to 80 characters.',
  invalid_score:'Complete the exercise again to save a new score.',
  invalid_practice:'Save two voiced takes of up to five minutes each.',
  deleted:'This practice has already been deleted.',not_found:'This practice is no longer available.',
  invalid_comparison:'Choose two days with the same target note.',
  export_limit:'Monthly export limit reached. Check My account for your reset date.',
  rate_limited:'Too many changes. Wait a minute and try again.'
};
export async function request<T>(owner:string,method='GET',id='',body?:object):Promise<T>{
  const res=await fetch('/api/practices'+(id?'/'+id:''),{
    method,cache:'no-store',signal:AbortSignal.timeout(20000),
    headers:{'Content-Type':'application/json','X-Requested-With':'fetch','X-Practice-Account':owner},
    body:body?JSON.stringify(body):undefined
  }).catch(()=>null);
  const json=await res?.json().catch(()=>null);
  if(!res?.ok||!json)throw new Error(messages[json?.error]??'Could not reach your library. Please try again.');
  return json;
}
