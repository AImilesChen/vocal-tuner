import {scoreKey} from '../../backend/scores.mjs';
import {note} from '../tuner/pitch';
import {summary} from '../matching/round';
import {intervalErrors} from '../matching/melody';
import {signed} from '../matching/Instruments';
import {compactDates} from './metrics';
import {dateLabel,type Score,type RecordItem} from './client';

export type Scored=RecordItem&{score:Score};
export const hasScore=(item:RecordItem):item is Scored=>!!item.score;
export const pattern=(s:Score)=>s.notes.map(note).join(' → ');
export const typeName=(s:Score)=>['','Single note','Two notes','Three notes','','Five-note test'][s.notes.length];
export const group=(item:Scored)=>scoreKey(item.score);
export const byTime=(a:Scored,b:Scored)=>a.created-b.created;
export const metrics={pitch:'Median pitch error',accuracy:'Pitch accuracy',interval:'Mean interval error'};
export type Metric=keyof typeof metrics;
export const format=(n:number)=>String(+n.toFixed(1));
export function stats(s:Score){
  const intervals=s.notes.length===5?[]:intervalErrors(s.answers);
  const {hits,median,worst,missed}=summary(s.answers);
  const interval=intervals.reduce((sum,x)=>sum+Math.abs(x),0)/Math.max(intervals.length,1);
  const accuracy=100*hits/s.notes.length;
  const matched=hits+' / '+s.notes.length;
  const advice=missed.length?note(s.notes[worst])+' was '+Math.abs(s.answers[worst].cents)+' cents '+
    (s.answers[worst].cents<0?'flat. Aim higher.':'sharp. Aim lower.'):'Every note was in tune. Repeat to check consistency.';
  return {hits,pitch:median!,intervals,interval,accuracy,matched,worst,advice};
}

export function again(s:Score,notes=s.notes){
  try{
    sessionStorage.setItem('vt-repeat',JSON.stringify({notes,range:notes===s.notes?s.range:'Custom',time:Date.now()}));
    location.assign('/pitch-matching-test/#repeat');
  }catch{location.assign('/pitch-matching-test/')}
}
export function since(days:number,until=Date.now()){
  const t=new Date(until);t.setHours(0,0,0,0);t.setDate(t.getDate()-days+1);
  return +t;
}
export function progressData(list:Scored[],days:number,metric:Metric){
  const start=since(days);
  const items=list.filter(i=>i.created>=start).sort(byTime);
  return {start,items,values:items.map(i=>stats(i.score)[metric])};
}
export function changeLabel(before:number,after:number,metric:Metric){
  const gain=metric==='accuracy'?after-before:before-after;
  if(gain===0)return 'No change';
  return format(Math.abs(gain))+(metric==='accuracy'?(gain>0?' pp higher':' pp lower'):
    (Math.abs(gain)===1?' cent':' cents')+(gain>0?' closer':' farther'));
}

export type ScoreReport={
  title:string;range:string;subtitle:string;labels:string[];rows:string[][];headline:string;tip:string;
  sampleEnd?:number;records:Scored[];request:{kind:'single'|'comparison'|'progress';ids:string[];days?:number;metric?:Metric};
};
export function scoreReport(records:Scored[],days?:number,metric:Metric='pitch',sampleEnd?:number):ScoreReport{
  const a=records[0],b=records[records.length-1],s=b.score;
  const first=stats(a.score),last=stats(s);
  const title=records.length===1?b.name:typeName(s);
  const subtitle=pattern(s)+' · '+s.range+' range';
  const ids=records.map(r=>r.id);
  const base={title,subtitle,records,sampleEnd,tip:last.advice};
  if(days){
    const unit=metric==='accuracy'?'%':' cents';
    const vals=records.map(r=>stats(r.score)[metric]);
    const best=metric==='accuracy'?Math.max(...vals):Math.min(...vals);
    return {...base,request:{kind:'progress',ids,metric,days},title:metrics[metric],range:dateLabel(since(days,sampleEnd))+' – '+dateLabel(sampleEnd??Date.now()),
      headline:changeLabel(first[metric],last[metric],metric),labels:['Measure','Value'],
      rows:[['Practices',String(ids.length)],['First',format(first[metric])+unit],['Latest',format(last[metric])+unit],['Best',format(best)+unit]]};
  }
  if(records.length===1){
    const rows=s.notes.map((n,i)=>[note(n),signed(s.answers[i].cents)+' cents']);
    if(s.first)rows.push(['First round',summary(s.first).hits+' / 5']);
    last.intervals.forEach((delta,i)=>rows.push([note(s.notes[i])+' → '+note(s.notes[i+1]),signed(delta)+' cents']));
    return {...base,request:{kind:'single',ids},range:dateLabel(b.created),headline:last.matched+' in tune · '+last.pitch+' cents median error',labels:['Target','Deviation'],rows};
  }
  const {range,labels}=compactDates(a.created,b.created);
  const rows=[['Notes in tune',first.matched,last.matched],['Median pitch error',first.pitch+' cents',last.pitch+' cents']];
  if(s.notes.length===5&&(a.score.first||s.first))rows.push(['First round',summary(a.score.first??a.score.answers).hits+' / 5',summary(s.first??s.answers).hits+' / 5']);
  last.intervals.forEach((d,i)=>rows.push([note(s.notes[i])+' → '+note(s.notes[i+1]),signed(first.intervals[i])+' cents',signed(d)+' cents']));
  if(last.intervals.length)rows.push(['Mean interval error',first.interval+' cents',last.interval+' cents']);
  return {...base,request:{kind:'comparison',ids},range,labels:['Measure',...labels],rows,headline:changeLabel(first.pitch,last.pitch,'pitch')};
}
