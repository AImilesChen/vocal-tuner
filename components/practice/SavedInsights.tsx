'use client';
import {useState} from 'react';
import {ArrowRight,AudioLines,Mic} from 'lucide-react';
import {TrackerPair,TrackerReports,TrackerTrend} from '../native/TrackerPage';
import {dateLabel,timeLabel,type RecordItem} from './client';
import {again,byTime,group,hasScore,pattern,scoreReport,since,typeName,type Scored,type ScoreReport} from './scoreData';

function stamp(r:Scored,list:Scored[]){
  const date=dateLabel(r.created);
  if(!list.some(item=>item!==r&&dateLabel(item.created)===date))return date;
  return new Date(r.created).toLocaleDateString('en-US',{month:'short',day:'numeric'})+' · '+timeLabel(r.created);
}
function exercise(r:Scored){
  const s=r.score;
  return typeName(s)+' · '+s.range+' · '+pattern(s.notes.length===5?{...s,notes:[...s.notes].sort((a,b)=>a-b)}:s);
}

// A trend uses the same targets throughout. A comparison also needs distinct local dates.
export function SavedInsights({items,preview}:{items:RecordItem[];preview:(data:ScoreReport)=>void}){
  const [period,setPeriod]=useState(30);
  const [exerciseKey,select]=useState('');
  const [first,earlier]=useState(''),[last,later]=useState('');
  const groups=new Map<string,Scored[]>();
  for(const r of items.filter(hasScore).sort(byTime)){
    const key=group(r);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key)!.push(r);
  }
  if(!groups.size)return <div className="tr-section tr-hint">
    <h2>Track your singing progress</h2>
    <p>Use Compare tuner days for saved takes. To track pitch accuracy, save a pitch test or piano exercise.</p>
    <a href="/pitch-matching-test/" className="tr-btn"><AudioLines/>Pitch Matching Test</a>
  </div>;
  const start=since(period);
  const defaultStart=since(30);
  const rank=(list:Scored[])=>Number(list.filter(r=>r.created>=defaultStart).length>1)*2+
    Number(dateLabel(list[0].created)!==dateLabel(list.at(-1)!.created));
  const options=[...groups.values()].sort((a,b)=>rank(b)-rank(a)||b.length-a.length||byTime(b.at(-1)!,a.at(-1)!));
  const list=groups.get(exerciseKey)??options[0],latest=list.at(-1)!;
  const recent=list.filter(r=>r.created>=start);
  const trend=recent.length>=2?scoreReport(recent,period):null;
  const from=list.filter(r=>dateLabel(r.created)!==dateLabel(latest.created));
  const before=from.find(r=>r.id===first)??from.at(-1);
  const to=before?list.filter(r=>r.created>before.created&&dateLabel(r.created)!==dateLabel(before.created)):[];
  const after=to.find(r=>r.id===last)??latest;
  const pair=before?scoreReport([before,after]):null;
  const reports=[scoreReport([after]),pair,trend].filter((r):r is ScoreReport=>!!r);
  return <section className="tr-section tr-saved">
    <h2>Track your singing progress</h2>
    <div className="tr-between tr-options">
      <select aria-label="Saved exercise" value={group(latest)} onChange={e=>{select(e.target.value);earlier('');later('')}}>
        {options.map(records=><option key={group(records[0])} value={group(records[0])}>{exercise(records.at(-1)!)}</option>)}
      </select>
      <div role="group" aria-label="Trend period" className="tr-tabs">{[7,30,90].map(n=>
        <button key={n} aria-pressed={period===n} onClick={()=>setPeriod(n)}>{n} days</button>)}</div>
    </div>
    {trend?<TrackerTrend trend={trend}/>:<div className="tr-panel tr-hint">
      <h3>{recent.length?'One score in this period':'No scores in this period'}</h3>
      <p>A trend needs two saved scores for the same exercise. Try a longer period, clear filters or repeat the exercise.</p>
      <button className="tr-btn" onClick={()=>again(latest.score)}><Mic/>Repeat exercise</button>
    </div>}
    {before&&pair?<><div className="tr-between tr-compare">
      <h2>Compare two practice days</h2>
      <div className="tr-line"><select aria-label="Earlier practice" value={before.id} onChange={e=>{earlier(e.target.value)}}>
        {from.map(r=><option value={r.id} key={r.id}>{stamp(r,from)}</option>)}</select><ArrowRight/>
      <select aria-label="Later practice" value={after.id} onChange={e=>later(e.target.value)}>
        {to.map(r=><option value={r.id} key={r.id}>{stamp(r,to)}</option>)}</select></div>
    </div><TrackerPair pair={pair}/></>:<p className="tr-wait">To compare days, save this exercise on another day or check your date filter.</p>}
    <TrackerReports reports={reports} preview={preview}/>
  </section>;
}
