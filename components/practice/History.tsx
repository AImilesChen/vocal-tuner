'use client';
import {useEffect,useMemo,useState} from 'react';
import {ArrowRight,AudioLines,Bookmark,CalendarDays,ChartNoAxesCombined,ChevronRight,Clock3,Eye,FileDown,Mic,Music2,ShieldCheck} from 'lucide-react';
import {inTune} from '../matching/round';
import {Plot} from '../tuner/Plot';
import {dateLabel,detailPath,duration,label,timeLabel,unpack,type RecordItem} from './client';
import {compare} from './comparison';
import {Results} from './Compare';
import {Report} from './Report';
import {examples,examplePair} from './sample';
import {Sheet} from './Sheet';
import {useAccount} from '../AccountArea';

export function HistoryTitle({sample=false}:{sample?:boolean}){
  const {state}=useAccount();
  const beta=typeof state==='object'&&state.plan==='pro-beta';
  return <div className="ph-row"><h1 tabIndex={-1}>Practice history</h1>
    {sample?<span className="ph-sample"><Eye size={16}/>Sample preview</span>
      :<span className="ph-pro">{beta?'PRO BETA':'PRO'}</span>}
  </div>;
}

function Activity({dates}:{dates?:string[]}){
  const end=new Date();
  const active=dates?new Set(dates):null;
  return <svg viewBox="0 0 102 52" aria-hidden="true">
    {Array.from({length:28},(_,i)=>{
      const day=new Date(end);
      day.setDate(day.getDate()-27+i);
      const practiced=active?active.has(dateLabel(+day)):[2,5,8,12,15,17,19].includes(i);
      return <rect key={i} x={i%7*15} y={Math.floor(i/7)*14} width="10" height="10" rx="2.5"
        fill={practiced?'var(--accent)':'#2a404d'}/>;
    })}
  </svg>;
}
export function Summary({items,dates}:{items?:RecordItem[];dates?:string[]}){
  const scores=items?.flatMap(i=>i.score?.answers??[])??[];
  const accuracy=scores.length?Math.round(100*scores.filter(a=>inTune(a.cents)).length/scores.length):null;
  const count=items?.length??12,days=dates?.length??7;
  const seconds=items?.reduce((s,i)=>s+i.seconds,0)??1680;

  return <div className="ph-stats" aria-label={items?'Practice totals':'Sample practice totals'} role="group">
    <div><AudioLines/><div><strong>{count}</strong>{count===1?'Practice':'Practices'}</div>
      <svg viewBox="0 0 124 56" aria-hidden="true">
        {[6,15,25,11,18,35,28,17,43,54,34,21,10,25,39,28,19,10,17,31,14,24,14,9,4].map((h,i)=>
          <rect key={i} x={5*i} y={28-h/2} width="3" height={h} rx="1.5" fill="currentColor" opacity={.5+.5*Math.sin(i*.13)}/>)}
      </svg>
    </div>
    <div><Clock3/><div><strong>{seconds<60?duration(seconds):<>{Math.round(seconds/60)} <small>min</small></>}</strong>Practice time</div>
      <svg viewBox="0 0 126 56" aria-hidden="true" fill="none" stroke="currentColor">
        {Array.from({length:13},(_,i)=><path key={i} opacity={.85-i*.046}
          d={`M0 ${29+i*.4} C25 ${-20+i*4},42 ${84-i*4},68 ${28-i*.45} S99 ${3+i*4.4},126 30`}/>)}
      </svg>
    </div>
    <div><CalendarDays/><div><strong>{days}</strong>{days===1?'Practice day':'Practice days'}</div>
      <Activity dates={dates}/>
    </div>
    {items&&<div title="Share of scored notes within ±10 cents. Tuner takes excluded."><Music2/><div><strong>{accuracy===null?'—':accuracy+'%'}</strong>Pitch accuracy</div>
      <svg viewBox="0 0 54 54" aria-hidden="true" fill="none" strokeWidth="6"><circle cx="27" cy="27" r="23" stroke="#304450"/>
        <circle cx="27" cy="27" r="23" pathLength="100" stroke="currentColor" strokeLinecap="round" transform="rotate(-90 27 27)" strokeDasharray={(accuracy??0)+' 100'}/></svg>
    </div>}
  </div>;
}

export function TakeKey(){
  return <div className="ph-key"><span>Take 1</span><span>Take 2</span></div>;
}
function traces(item:RecordItem){
  return item.takes.map((t,i)=>({key:String(i+1),points:unpack(t).points,stopped:true}));
}
export function HistoryRow({item,preview}:{item:RecordItem;preview?:()=>void}){
  const targets=[...new Set(item.takes.map(t=>label(t.target)))].join(' / ');
  const date=preview?new Date(item.created).toLocaleDateString('en-US',{month:'short',day:'numeric'}):'';
  const time=timeLabel(item.created);
  const contents=<>
    <span className="ph-tile">{item.takes.every(t=>t.target==='nearest')?<AudioLines/>:<Music2/>}</span>
    <div className="ph-name"><strong title={item.name}>{item.name}</strong>
      <time dateTime={new Date(item.created).toISOString()}>
        <span className="ph-wide">{date&&date+' · '}{time}</span>
        <span className="ph-small">{date||time} · {duration(item.seconds)} · 2 takes</span>
      </time>
    </div>
    {!preview&&<span className="ph-target">{targets}</span>}
    <Plot mini label="Pitch traces" lines={traces(item)}/>
    <span className="ph-duration">{duration(item.seconds)}</span><span className="ph-count">2 takes</span><ChevronRight/>
  </>;
  return preview?<button type="button" className="ph-record" onClick={preview}>{contents}</button>:
    <a className="ph-record" href={detailPath(item.id)}>{contents}</a>;
}

export function FirstPractice({children}:{children:React.ReactNode}){
  return <div className="ph">
    <HistoryTitle/>
    {children}
    <section className="ph-empty">
      <div className="ph-hero" aria-hidden="true">
        <svg viewBox="0 0 250 250" fill="none" stroke="currentColor">
          {[64,92,120].map((r,i)=><circle key={r} cx="125" cy="125" r={r} opacity={.36-.13*i}/>)}
          {Array.from({length:72},(_,i)=><path key={i} d={i%6?'M125 25v5':'M125 25v10'}
            transform={`rotate(${i*5} 125 125)`} strokeWidth="1.4" opacity={i%6?.37:.88}/>)}
        </svg>
        <span><Mic/></span>
      </div>
      <h2>Save your first practice</h2>
      <p>Record two takes or finish a pitch test or piano exercise, then choose <b>Save practice</b>.</p>
      <div className="ph-start">
        <a className="pc-btn main" href="/"><Mic/>Open tuner</a>
        <a href="/pitch-matching-test/" className="pc-btn">Pitch matching test</a>
        <a href="/pitch-matching-test/#pitch-exercises" className="pc-btn">Piano practice</a>
      </div>
      <div className="ph-secure"><ShieldCheck size={16}/>Only pitch data is saved. No audio.</div>
    </section>
    <ol className="ph-steps">
      <li><span className="ph-tile"><AudioLines/></span><div><h2>Record two takes</h2><p>Sing the same phrase twice.</p></div></li>
      <li><span className="ph-tile"><Bookmark/></span><div><h2>Save your practice</h2><p>Name it and save both pitch curves.</p></div></li>
      <li><span className="ph-tile"><ChartNoAxesCombined/></span><div><h2>Compare days</h2><p>Practice the same target note on another day.</p></div></li>
    </ol>
  </div>;
}

const explore=<a className="pc-btn main" href="/pricing/">Explore Pro<ArrowRight/></a>;
export function SampleHistory(){
  const [view,setView]=useState(()=>location.hash);
  const [selected,select]=useState<RecordItem>();
  const data=useMemo(()=>compare(examplePair),[]);
  useEffect(()=>{
    const sync=()=>{select(undefined);setView(location.hash)};
    window.addEventListener('hashchange',sync);
    return ()=>window.removeEventListener('hashchange',sync);
  },[]);
  useEffect(()=>{
    if(view==='#sample'||view==='#sample/report'){
      window.scrollTo(0,0);
      document.querySelector<HTMLElement>('.pc-page h1')?.focus({preventScroll:true});
    }
  },[view]);
  if(view==='#sample/report')return <Report data={data} back={()=>{location.hash='sample'}}/>;
  if(view==='#sample')return <Results data={data} sample/>;
  return <div className="ph ph-free">
    <div className="ph-title"><HistoryTitle sample/><a href="/" className="pc-btn ph-wide"><Mic/>Open tuner</a></div>
    <p className="ph-intro">{location.pathname.split('/')[2]?'You need Pro to open a saved practice.':'Free practices aren’t saved to your account.'} Here’s a sample Pro history. <a className="vt-tracker-link" href="/singing-practice-tracker/">Explore score trends and reports</a></p>
    <Summary/>
    <div className="ph-columns">
      <section>
        <div className="ph-sub"><h2>Sample practices</h2><TakeKey/></div>
        {examples.map(item=><HistoryRow key={item.id} item={item} preview={()=>select(item)}/>)}
        <a className="ph-link" href="#sample"><ChartNoAxesCombined/>View sample comparison<ArrowRight/></a>
      </section>
      <aside className="ph-upgrade">
        <div className="ph-art"><span><Bookmark size={32}/></span></div>
        <h2>Save your progress</h2>
        <p className="ph-small">Save practices, compare days and download reports with Pro.</p>
        <ul><li><Bookmark/>Save pitch curves and scores</li><li><ChartNoAxesCombined/>Compare across days</li>
          <li><FileDown/>Download practice reports</li></ul>
        {explore}<a href="/" className="ph-link ph-small">Open tuner</a>
      </aside>
    </div>
    {selected&&<Sheet title="Sample practice" close={()=>select(undefined)}>
      <div className="pc-body">
        <h2>{selected.name}</h2><p>Sample practice · {dateLabel(selected.created)}</p>
        <div className="pc-preview"><TakeKey/><Plot label="Sample pitch comparison" lines={traces(selected)}/></div>
        <button className="pc-btn" onClick={()=>select(undefined)}>Back to sample practices</button>
      </div>
    </Sheet>}
  </div>;
}
