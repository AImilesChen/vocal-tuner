'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {ArrowRight,ArrowUpRight,AudioLines,Check,ChevronRight,Clock3,Download,Eye,FileMusic,FileText,GitCompareArrows,History,Mic,Piano,ShieldCheck,TrendingDown,TrendingUp,ChartNoAxesCombined} from 'lucide-react';
import {SiteHeader,SiteFooter} from '../site/SiteChrome';
import {useAccount,signInPath} from '../AccountArea';
import {Piano as Keyboard} from '../matching/MelodyExercises';
import {Score,signed} from '../matching/Instruments';
import {Chips} from '../practice/SaveScore';
import {Sheet} from '../practice/Sheet';
import {detailPath,dateLabel,duration,timeLabel,type RecordItem} from '../practice/client';
import {again,hasScore,pattern,scoreReport,since,stats,typeName,type ScoreReport} from '../practice/scoreData';
import {drawScoreChart,scorePaper,scorePDF} from '../practice/scorePaper';
import {library,series,latest,tests,tuner,sampleEnd} from '../practice/trackerSample';
import {note} from '../tuner/pitch';
import type {NativeRouteProps} from './registry';
import copy from '../../content/singing-practice-tracker.json';

const demo=<span className="tr-sample"><Eye size={16}/>Sample preview</span>;
const tools=['All practices','Vocal Tuner','Pitch Test','Piano'];
const ranges=['All ranges','Low','Mid','High'];
const day=(item:RecordItem)=>new Date(item.created).toLocaleDateString('en-US',{month:'short',day:'numeric'});
const toolOf=(r:RecordItem)=>!r.score?1:r.score.notes.length===5?2:3;
function Tabs({options,value,set,label}:{options:string[];value:number;set:(n:number)=>void;label:string}){
  return <div role="group" aria-label={label} className="tr-tabs">{options.map((name,i)=>
    <button key={name} aria-pressed={value===i} onClick={()=>set(i)}>{name}</button>)}</div>;
}
function Waves(){
  const lines=Array.from({length:24},(_,i)=>{
    const path=Array.from({length:82},(_,j)=>{
      const t=j/81;
      const y=89+Math.sin(6.85*t+.5+i*.064)*Math.pow(1-t,.74)*70+(i-13)*Math.sin(6*t+1.5)*1.1;
      return (j?'L':'M')+(470*t).toFixed(1)+' '+y.toFixed(1);
    }).join(' ');
    return <path key={i} d={path} stroke={i%3?'#32dbbf':'#42cfff'} opacity={.1+.61*Math.pow(1-i/24,4)} fill="none"/>;
  });
  return <div className="tr-waves" aria-hidden="true">{[0,1].map(i=><svg key={i} viewBox="0 0 470 180">{lines}</svg>)}</div>;
}
function Actions(){
  const {state}=useAccount();
  const pro=typeof state==='object'&&state.plan!=='free';
  return <div className="tr-actions">
    <a href="/" className="tr-btn main"><Mic/>Start practicing</a>
    <a className="tr-btn" href={pro?'/history/':'/pricing/'}>{pro?'My history':'Explore Pro'}<ArrowRight/></a>
  </div>;
}
function Traces({item,axes=false}:{item:RecordItem;axes?:boolean}){
  const height=axes?140:52;
  return <svg className="tr-traces" role="img" aria-label="Sample A4 pitch traces for two takes" viewBox={'0 0 300 '+height}>
    {axes&&[0,1,2,3,4].map(i=><g key={i} stroke="#334857" strokeWidth=".8">
      <path d={'M'+(10+70*i)+' 9v122M10 '+(10+i*30)+'h280'}/></g>)}
    {item.takes.map((t,i)=><polyline key={i} fill="none" strokeWidth={axes?2.3:2} stroke={i?'var(--accent)':'#68ccff'} strokeDasharray={i?'':'5 4'}
      points={t.points.map(([ms,m])=>10+280*ms/t.points.at(-1)![0]+','+(height/2-((m??6900)-6900)*height/110)).join(' ')}/>)}
  </svg>;
}
export function TrackerSummary({items,end=sampleEnd}:{items:RecordItem[];end?:number}){
  const answers=items.flatMap(i=>i.score?.answers??[]);
  const days=new Set(items.map(r=>dateLabel(r.created)));
  const percent=answers.length?Math.round(100*answers.filter(a=>Math.abs(a.cents)<=10).length/answers.length):null;
  const secs=items.reduce((n,r)=>n+r.seconds,0);
  return <div className="tr-totals">
    <div><div><b>{items.length}</b>Practices</div><div className="tr-sound" aria-hidden="true">{Array.from({length:31},(_,i)=><i key={i} style={{height:5+Math.abs(Math.sin(i*1.87))*28*Math.sin(i*.099)}}/>)}</div></div>
    <div><div><b>{secs>=60?Math.round(secs/60):Math.round(secs)} <small>{secs>=60?'min':'sec'}</small></b>Practice time</div><Clock3/></div>
    <div><div><b>{days.size}</b>Practice days</div><div className="tr-heat" aria-hidden="true">{Array.from({length:30},(_,i)=><i key={i} className={days.has(dateLabel(since(30-i,end)))?'lit':''}/>)}</div></div>
    <div title="Scored notes within ±10 cents. Tuner takes excluded."><div><b>{percent===null?'—':percent+'%'}</b>Pitch accuracy</div>
      <div className="tr-circle" style={{background:'conic-gradient(var(--accent) '+(percent??0)+'%, #304452 0)'}}/></div>
  </div>;
}
function Samples({member,open}:{member:boolean;open:(r:RecordItem)=>void}){
  const [tool,pick]=useState(0),[range,select]=useState(0),[period,set]=useState(30),[limit,expand]=useState(3);
  const visible=library.filter(r=>(!tool||tool===toolOf(r))&&(!range||r.score?.range===ranges[range])&&r.created>=since(period,sampleEnd));
  return <section className="tr-library">
    {member?<div className="tr-member-head">
      <div><div className="tr-line"><h1>Practice history</h1>{demo}</div>
        <p>These scores are examples. Pro saves your own practices and tracks progress over time.</p></div>
      <div className="tr-actions"><a className="tr-btn" href="/pricing/">Explore Pro</a>
        <a className="tr-btn main" href="/"><Mic/>Open tuner</a></div>
    </div>:<div className="tr-line"><h2>Practice history</h2>{demo}</div>}
    <TrackerSummary items={visible}/>
    <div className="tr-between tr-filters">
      <Tabs options={tools} label="Sample tool" value={tool} set={i=>{pick(i);select(0);expand(3)}}/>
      <div className="tr-line">
        <select aria-label="Sample history period" value={period} onChange={e=>{set(+e.target.value);expand(3)}}>{[7,30].map(n=><option key={n} value={n}>Last {n} days</option>)}</select>
        {tool!==1&&<select aria-label="Sample history range" value={range} onChange={e=>{select(+e.target.value);expand(3)}}>
          {ranges.map((r,i)=>tool!==2||i===0||i===2?<option key={i} value={i}>{i?r+' range':r}</option>:null)}
        </select>}
      </div>
    </div>
    <div aria-live="polite">{visible.slice(0,limit).map((r,i)=>{
      const Icon=[History,Mic,AudioLines,Piano][toolOf(r)];
      return <div key={r.id}>
        {(!i||day(r)!==day(visible[i-1]))&&<h3 className="tr-day">{dateLabel(r.created)}</h3>}
        <button className="tr-row" onClick={()=>open(r)}>
          <span className="tr-icon"><Icon/></span>
          <span><b>{r.name}</b><small>{timeLabel(r.created)}<span className="tr-mobile"> · {r.score?typeName(r.score):'Vocal Tuner'}</span></small></span>
          <span className="tr-wide">{toolOf(r)===3?'Piano · '+r.score!.notes.length+' notes':tools[toolOf(r)]}</span>
          <span className="tr-wide tr-art">{!r.score?<Traces item={r}/>:r.score.notes.length===5?<Chips data={r.score}/>:<Keyboard notes={r.score.notes} answers={r.score.answers}/>}</span>
          <span><b>{r.score?stats(r.score).matched:'2 takes'}</b><small>{r.score?stats(r.score).pitch+' cents':duration(r.seconds)}</small></span><ChevronRight/>
        </button>
      </div>;
    })}</div>
    <div className="tr-actions tr-browse">
      {visible.length>3&&<button onClick={()=>expand(limit===3?visible.length:3)}>{limit===3?'Show all '+visible.length:'Show less'}</button>}
      <a href="#compare">View sample comparison <ArrowRight/></a>
    </div>
  </section>;
}
function ScoreChart({data}:{data:ScoreReport}){
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const el=ref.current!;
    const paint=()=>{
      const w=el.clientWidth,h=el.clientHeight;
      if(!w||!h)return;
      el.width=w*2;el.height=h*2;
      const c=el.getContext('2d')!;c.scale(2,2);
      drawScoreChart(c,data,w,h);
    };
    const observer=new ResizeObserver(paint);
    observer.observe(el);paint();return ()=>observer.disconnect();
  },[data]);
  return <canvas ref={ref} className="tr-chart" role="img" aria-label={data.title+' · '+data.range+' · '+data.headline}/>;
}
function ReportImage({data,large=false}:{data:ScoreReport;large?:boolean}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const [error,fail]=useState(false);
  useEffect(()=>{
    let active=true;
    const logo=new Image();logo.src='/brand/logo.svg';
    Promise.all([logo.decode(),document.fonts.ready]).then(()=>{
      if(active&&canvas.current)scorePaper(canvas.current,logo,data,large?3:2);
    }).catch(()=>{if(active)fail(true)});
    return ()=>{active=false};
  },[data,large]);
  return error?<p role="alert">Report preview unavailable. Reload to try again.</p>:
    <canvas width="612" height="842" ref={canvas} className="tr-paper" aria-label={(data.sampleEnd?'Sample report · ':'Report · ')+data.headline} role="img"/>;
}
const reportTypes=['Single practice','Comparison','Progress'];
function ReportDialog({data,close}:{data:ScoreReport;close:()=>void}){
  const [busy,wait]=useState(false),[error,fail]=useState(false);
  async function download(){
    if(busy)return;
    wait(true);fail(false);
    try{
      const logo=new Image();logo.src='/brand/logo.svg';await logo.decode();
      const pdf=await scorePDF(data,logo);
      const a=document.createElement('a');a.href=URL.createObjectURL(pdf);
      a.download='Vocal-Tuner-sample-'+data.request.kind+'.pdf';
      document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    }catch{fail(true)}finally{wait(false)}
  }
  return <Sheet title="Sample report" close={close} busy={busy}>
    <div className="pc-body tr-modal"><h2>Sample report</h2>
      <ReportImage data={data} large/>
      {error&&<p role="alert">Could not prepare the PDF. Please try again.</p>}
      <button className="pc-btn main" disabled={busy} onClick={download}><Download/>{busy?'Preparing PDF…':'Download sample PDF'}</button>
    </div>
  </Sheet>;
}
function Tools({member,reports,preview}:{member:boolean;reports:ScoreReport[];preview:(d:ScoreReport)=>void}){
  const score=tests[0].score,s=latest.score;
  return <section className="tr-section" id="tools">
    {!member&&<><h2>What can you track?</h2>
    <div className="tr-tools">
      <article><h3>Vocal Tuner</h3><p>Compare two takes of the same phrase and see where the pitch drifts.</p>
        <div><Traces item={tuner[0]} axes/></div><a href="/">Open tuner <ArrowRight/></a></article>
      <article><h3>Pitch Matching Test</h3><p>Sing back five notes. Compare your first score with your retry.</p>
        <div><Score answers={score.answers} hits={stats(score).hits}/><Chips data={score}/></div>
        <a href="/pitch-matching-test/">Take the test <ArrowRight/></a></article>
      <article><h3>Piano practice</h3><p>Repeat one, two or three notes and check the space between them.</p>
        <div><Keyboard notes={s.notes} answers={s.answers}/></div><a href="/pitch-matching-test/#pitch-exercises">Try piano practice <ArrowRight/></a></article>
    </div></>}
    <TrackerReports reports={reports} preview={preview} sample/>
  </section>;
}
export function TrackerReports({reports,preview,sample=false}:{reports:ScoreReport[];preview:(data:ScoreReport)=>void;sample?:boolean}){
  const [selected,choose]=useState<ScoreReport['request']['kind']>('comparison');
  const current=reports.find(r=>r.request.kind===selected)??reports[0];
  const kinds=['single','comparison','progress'];
  const descriptions=['Review every note in one exercise.','See what changed between two dates.','Follow a trend over 7, 30 or 90 days.'];
  return (
    <div className="tr-report" id="reports">
      <div className="tr-book"><ReportImage data={current}/></div>
      <div className="tr-report-copy">
        <h2>Download your singing practice report</h2><p>Keep a PDF for your next lesson or share it with your vocal coach. Choose the view that fits your goal.</p>
        <label className="tr-type">Report type<select value={current.request.kind} onChange={e=>choose(e.target.value as typeof selected)}>
          {reports.map(({request:{kind}})=><option key={kind} value={kind}>{reportTypes[kinds.indexOf(kind)]}</option>)}</select></label>
        <div className="tr-kinds">{reports.map(({request:{kind}})=>{
          const i=kinds.indexOf(kind),t=reportTypes[i];
          const Icon=[FileMusic,GitCompareArrows,ChartNoAxesCombined][i];
          return <button key={t} aria-pressed={current.request.kind===kind} onClick={()=>choose(kind)}><span className="tr-icon"><Icon/></span>
            <span><b>{t}</b><small>{descriptions[i]}</small></span>{current.request.kind===kind&&<Check/>}</button>;
        })}</div>
        <button className="tr-btn main" onClick={()=>preview(current)}><FileText/>{sample?'View sample report':'View report'}</button>
        <small><ShieldCheck/>Pitch data only. No audio.</small>
      </div>
    </div>
  );
}
function Progress({member,preview}:{member:boolean;preview:(d:ScoreReport)=>void}){
  const [period,change]=useState(1),[range,setRange]=useState('Mid'),[count,size]=useState(3);
  const [first,earlier]=useState(''),[last,later]=useState('');
  const days=[7,30,90][period];
  const items=useMemo(()=>series.filter(r=>r.score.range===range&&r.score.notes.length===count&&r.created>=since(days,sampleEnd)),[range,count,days]);
  const before=items.find(r=>r.id===first)??items.find(r=>day(r)==='Dec 18')??items[0];
  const after=items.find(r=>r.id===last&&r.created>before.created)??items.at(-1)!;
  const trend=useMemo(()=>scoreReport(items,days,'pitch',sampleEnd),[items,days]);
  const pair=useMemo(()=>scoreReport([before,after],undefined,'pitch',sampleEnd),[before,after]);
  const reset=()=>{earlier('');later('')};
  return <>
    <section className="tr-section" id="progress">
      <div className="tr-between tr-progress-title"><h2>Track your singing progress</h2>{demo}</div>
      <div className="tr-between tr-options"><div className="tr-line">
        <select aria-label="Piano exercise" value={count} onChange={e=>{size(+e.target.value);setRange('Mid');reset()}}>
          <option value="3">Three notes</option><option value="2">Two notes</option></select>
        <select aria-label="Exercise range" value={range} onChange={e=>{setRange(e.target.value);reset()}}>
          {(count===3?ranges.slice(1):['Mid']).map(t=><option key={t} value={t}>{t} range</option>)}
        </select></div>
        <Tabs label="Trend period" options={['7 days','30 days','90 days']} value={period} set={n=>{change(n);reset()}}/>
      </div>
      <TrackerTrend trend={trend}/>
      <div className="tr-between tr-compare" id="compare"><h2>Compare two practice days</h2>
        <div className="tr-line"><select aria-label="Earlier day" value={before.id} onChange={e=>earlier(e.target.value)}>
          {items.slice(0,-1).map(r=><option key={r.id} value={r.id}>{day(r)}</option>)}</select><ArrowRight/>
        <select aria-label="Later day" value={after.id} onChange={e=>later(e.target.value)}>
          {items.filter(r=>r.created>before.created).map(r=><option key={r.id} value={r.id}>{day(r)}</option>)}</select></div>
      </div>
      <TrackerPair pair={pair}/>
    </section>
    <Tools member={member} reports={[scoreReport([after],undefined,'pitch',sampleEnd),pair,trend]} preview={preview}/>
  </>;
}
export function TrackerTrend({trend}:{trend:ScoreReport}){
  const items=trend.records,after=items.at(-1)!;
  const Direction=stats(after.score).pitch>stats(items[0].score).pitch?TrendingUp:TrendingDown;
  return (
      <div className="tr-panel">
        <div className="tr-between"><h3>Median pitch error</h3><small>Lower is better</small></div>
        <div className="tr-stats">{[2,1,0].map(i=><div key={i}><b>{trend.rows[i][1]}</b><small>{trend.rows[i][0]}</small></div>)}
          <strong aria-live="polite"><Direction/>{trend.headline}</strong></div>
        <ScoreChart data={trend}/>
        <div className="tr-between tr-caption"><small><Piano/>{pattern(after.score)}</small><small>One point per practice</small></div>
        <details><summary>See {items.length} {trend.sampleEnd?'sample':'saved'} scores</summary>
          {items.map(r=><div className="tr-between" key={r.id}>{trend.sampleEnd?day(r):<a href={detailPath(r.id)}>{dateLabel(r.created)} · {timeLabel(r.created)}</a>}<span>{stats(r.score).pitch} cents</span></div>)}
        </details>
      </div>
  );
}
export function TrackerPair({pair}:{pair:ScoreReport}){
  const [before,after]=pair.records;
  const a=stats(before.score),b=stats(after.score),gaps=b.intervals;
  const pos=Math.abs(gaps[1])>Math.abs(gaps[0])?1:0;
  const interval=after.score.notes.slice(pos,pos+2);
  return (
      <div className="tr-analysis" data-notes={after.score.notes.length}>
        <div className="tr-panel">
          <div className="tr-between"><h3>Pitch by note</h3><small className="tr-legend"><span>○ {pair.labels[1]}</span> ● {pair.labels[2]}</small></div>
          <ScoreChart data={pair}/><small>Cents from target</small>
          <span className="sr-practice">{after.score.notes.map((n,i)=>note(n)+' '+signed(before.score.answers[before.score.notes.indexOf(n)].cents)+' to '+signed(after.score.answers[i].cents)+' cents').join(', ')}</span>
        </div>
        <div className="tr-story" aria-live="polite">
          <h3>{b.pitch<=a.pitch?<TrendingUp/>:<TrendingDown/>}{pair.headline}</h3>
          <p>Median pitch error went from {a.pitch} to {b.pitch} cents.</p>
          <table><thead><tr>{pair.labels.map(t=><th key={t}>{t}</th>)}</tr></thead>
          <tbody>{pair.rows.slice(0,2).map(([l,x,y])=><tr key={l}><th>{l}</th><td>{x}</td><td>{y}</td></tr>)}</tbody></table>
          <div className="tr-between tr-try">{gaps.length?<><div><h3>Practice {interval.map(note).join(' → ')}</h3>
            <p>{Math.abs(gaps[pos])<=10?'This step was on target. Repeat it to check consistency.':'This step was '+Math.abs(gaps[pos])+' cents too '+(gaps[pos]>0?'wide.':'narrow.')}</p></div>
            <button className="tr-btn main" onClick={()=>again(after.score,interval)}><Piano/>Try this pair</button></>:<>
            <div><h3>Next practice</h3><p>{pair.tip}</p></div>
            <button className="tr-btn main" onClick={()=>again(after.score)}><Mic/>Repeat exercise</button></>}</div>
        </div>
      </div>
  );
}
function Guide(){
  const guide=copy.sections[0];
  return <>
    <section className="tr-section" id="how-to">
      <h2>{guide.title}</h2>
      <ol className="tr-guide">{guide.steps.map((s,i)=><li key={s.title}><span>{i+1}</span>
        <div><h3>{s.title}</h3><p>{s.body}</p></div></li>)}</ol>
      <p className="tr-note">Not sure where to start? <a href="/vocal-range-test/">Find your vocal range</a> and bring comfortable notes into the pitch matching test.</p>
    </section>
    <section id="faq" className="tr-faq">
      <div><h2>Frequently asked questions</h2><p>Still have a question?</p>
        <a href="/contact/">Contact support <ArrowUpRight/></a></div>
      <div>{copy.faq.map(({question,answer},i)=><details key={question} open={i===0}>
        <summary>{question}</summary><p>{answer}</p>
      </details>)}</div>
    </section>
    <section className="tr-end"><Waves/><h2>Ready to sing?</h2><Actions/></section>
  </>;
}

export function PublicTracker({guest=false,member=false}:{guest?:boolean;member?:boolean}){
  const [record,pick]=useState<RecordItem>();
  const [report,preview]=useState<ScoreReport>();
  return <div className={member?"tracker tr-member":"tracker"}>
    {!member&&<section className="tr-intro"><Waves/><h1>{copy.h1}</h1><p>{copy.heroText}</p>
      <Actions/>
      {guest&&<p className="tr-sign"><a href={signInPath('/history/')}>Sign in with Google</a> to open your saved practices.</p>}
    </section>}
    <Samples member={member} open={r=>hasScore(r)?preview(scoreReport([r],undefined,'pitch',sampleEnd)):pick(r)}/>
    <Progress preview={preview} member={member}/>
    {member?<div className="tr-actions tr-member-end"><a href="/pricing/">Save your own progress with Pro →</a></div>:<Guide/>}
    {report&&<ReportDialog data={report} close={()=>preview(undefined)}/>}
    {record&&<Sheet title="Sample tuner session" close={()=>pick(undefined)}>
      <div className="pc-body tr-modal"><h2>{record.name}</h2><p>Sample practice · {dateLabel(record.created)} · {duration(record.seconds)}</p>
        <Traces item={record} axes/><div className="tr-takes"><span>– – Take 1</span><span>━━ Take 2</span></div>
        <a className="pc-btn main" href="/?target=A4">Practice A4</a></div>
    </Sheet>}
  </div>;
}
export function TrackerPage({config,route}:NativeRouteProps){
  return <><SiteHeader config={config} route={route}/>
    <main id="main" className="tr-main"><PublicTracker/></main>
    <SiteFooter config={config} route={route}/></>;
}
