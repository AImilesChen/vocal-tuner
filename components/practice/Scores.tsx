'use client';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,AudioLines,ChartNoAxesCombined,ChevronRight,FileText,Piano,RotateCcw,Square,Volume2} from 'lucide-react';
import {note} from '../tuner/pitch';
import {summary} from '../matching/round';
import {Piano as Keys} from '../matching/MelodyExercises';
import {Score,signed,tint} from '../matching/Instruments';
import {useMatchingAudio} from '../matching/useMatchingAudio';
import {dateLabel,detailPath,timeLabel,type RecordItem} from './client';
import {again,byTime,format,group,hasScore,metrics,pattern,progressData,scoreReport,stats,typeName,type Metric,type Scored,type ScoreReport} from './scoreData';
import {drawScoreChart} from './scorePaper';
import {Report} from './Report';
import {Chips} from './SaveScore';

export function ScoreRow({item}:{item:Scored}){
  const s=item.score,five=s.notes.length===5;
  const Icon=five?AudioLines:Piano;
  const {matched,pitch}=stats(s);
  return <a href={detailPath(item.id)} className="ph-record sc-record">
    <span className="ph-tile"><Icon/></span>
    <div className="ph-name"><strong>{item.name}</strong>
      <time>{timeLabel(item.created)} · {typeName(s)}</time></div>
    <span className="ph-target">{s.range} range</span>
    <div className="sc-mini">{five?<Chips data={s}/>:<Keys notes={s.notes} answers={s.answers}/>}</div>
    <div className="sc-right"><b>{matched}</b><small>{pitch} cents</small></div><ChevronRight/>
  </a>;
}
function Chart({report}:{report:ScoreReport}){
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const el=ref.current!;
    function render(){
      const w=el.clientWidth,h=el.clientHeight;
      if(!w||!h)return;
      el.width=2*w;el.height=2*h;
      const ctx=el.getContext('2d')!;
      ctx.scale(2,2);drawScoreChart(ctx,report,w,h);
    }
    const observer=new ResizeObserver(render);
    observer.observe(el);render();
    return ()=>observer.disconnect();
  },[report]);
  return <canvas className="sc-chart" ref={ref} role="img" aria-label={report.title+' · '+report.headline}/>;
}
function CompareTable({data}:{data:ScoreReport}){
  return <table className="sc-table"><thead><tr>{data.labels.map(t=><th key={t}>{t}</th>)}</tr></thead>
    <tbody>{data.rows.map(([t,a,b])=><tr key={t}><th>{t}</th><td>{a}</td><td>{b}</td></tr>)}</tbody></table>;
}

function moveTop(){requestAnimationFrame(()=>window.scrollTo({top:0,behavior:'instant'}))}
export function ScorePreview({data,owner,close}:{data:ScoreReport;owner:string;close:()=>void}){
  const [selected,select]=useState(-1);
  const kind=data.request.kind;
  const labels={single:'Single practice',comparison:'Comparison report',progress:'Progress report'};
  const choices=<label className="sc-choice">Report type
    <select disabled={kind==='single'} value={selected} onChange={e=>select(Number(e.target.value))}>
      <option value={-1}>{labels[kind]}</option>
      {kind!=='single'&&data.records.map((r,i)=><option key={r.id} value={i}>Single · {dateLabel(r.created)} · {timeLabel(r.created)}</option>)}
    </select></label>;
  return <Report key={selected} owner={owner} data={selected<0?data:scoreReport([data.records[selected]])} back={close} options={choices}/>;
}
export function ScoreDetail({item,owner,edit}:{item:Scored;owner:string;edit:React.ReactNode}){
  const s=item.score,five=s.notes.length===5;
  const {hits,pitch,intervals,advice,worst}=stats(s);
  const [preview,show]=useState(false);
  const {lesson,stop,playLesson,lessonError}=useMatchingAudio();
  function listen(id:string,notes:number[]){
    const active=lesson?.id===id,Icon=active?Square:Volume2;
    return <button className="sc-listen" aria-label={(active?'Stop ':'Play ')+notes.map(note).join(' ')} onClick={()=>playLesson(id,notes)}>
      <Icon/>{id==='all'&&(active?'Stop':five?'Play targets':'Play sequence')}</button>;
  }
  if(preview)return <ScorePreview owner={owner} data={scoreReport([item])} close={()=>{show(false);moveTop()}}/>;
  const report=<button className="pc-btn" onClick={()=>{stop();show(true);moveTop()}}><FileText/>View report</button>;
  return <div className="sc">
    <div className="sc-between"><a className="pc-return" href="/history/"><ArrowLeft/>Practice history</a>{edit}</div>
    <div className="sc-between sc-title"><div><h1>{item.name}</h1>
      <p>{typeName(s)} · {s.range} range · {dateLabel(item.created)}</p></div><div className="sc-wide">{report}</div></div>
    <div className="sc-detail">
      <div>
        <div className="sc-summary"><Score answers={s.answers} hits={hits}/><div><h2>{five?s.range+' range':pattern(s)}</h2>
          <p>Median absolute error</p><strong>{pitch} cents</strong></div></div>
        {five?<div className="sc-first">
          <p>First round <b>{summary(s.first??s.answers).hits} / 5</b></p>
          {s.first&&<p>After retry <b>{hits} / 5</b></p>}</div>:
          <Keys notes={s.notes} answers={s.answers} active={lesson?.key}/>}
        <div className="sc-between">{listen('all',s.notes)}<small>{s.notes.length} {s.notes.length===1?'note':'notes'}</small></div>
        {lessonError&&<p role="alert">Check audio output and try again.</p>}
      </div>
      <div className="sc-panel">
        <div className="sc-between"><h2>Pitch by note</h2><small>In tune · ±10 cents</small></div>
        <div className="sc-bars">{s.answers.map(({cents},i)=>{
          const max=Math.max(30,...s.answers.map(a=>Math.abs(a.cents)));
          return <div key={i} style={{color:tint(cents)}}><b>{note(s.notes[i])}</b>
            <div style={{background:'linear-gradient(to right, transparent '+(50-500/max)+'%, #133733 '+(50-500/max)+'% '+(50+500/max)+'%, transparent 0)'}}>
              <i style={{left:50+50*Math.min(0,cents)/max+'%',width:50*Math.abs(cents)/max+'%'}}><em style={{left:cents<0?'0%':'100%'}}/></i>
            </div><span>{signed(cents)} cents</span>{listen(''+i,[s.notes[i]])}</div>;
        })}</div>
        {intervals.length>0&&<div className="sc-first"><h2>Interval accuracy</h2>{intervals.map((x,i)=>
          <p key={i}>{note(s.notes[i])} → {note(s.notes[i+1])} · {Math.abs(x)<=10?'On target':x<0?'Too narrow':'Too wide'}
            <b style={{color:tint(x)}}>{signed(x)} cents</b></p>)}</div>}
        {s.first&&s.first.map((a,i)=>a.cents!==s.answers[i].cents&&<p key={i}>{note(s.notes[i])} changed from {signed(a.cents)} to {signed(s.answers[i].cents)} cents.</p>)}
      </div>
    </div>
    <div className="sc-between sc-focus"><div><h2>{hits===s.notes.length?'In tune':'Focus on '+note(s.notes[worst])}</h2><p>{advice}</p></div>
      <div className="sc-actions"><a className="pc-btn" href={'/history/#scores/'+item.id}><ChartNoAxesCombined/> Compare days</a>
      <button className="pc-btn main" onClick={()=>again(s)}><RotateCcw/>Practice again</button></div>
    </div><div className="sc-small">{report}</div>
  </div>;
}
function Empty({s}:{s?:Scored}){
  return <div className="pc-empty"><h2>{s?'Save another practice':'Save your first score'}</h2>
    <p>{s?'Repeat the same exercise on another day to compare results.':'Finish a pitch test or a piano exercise, then choose Save practice.'}</p>
    {s?<button className="pc-btn main" onClick={()=>again(s.score)}>Practice again</button>:<a className="pc-btn main" href="/pitch-matching-test/">Pitch matching test</a>}</div>;
}
const back=<a className="pc-return" href="/history/"><ArrowLeft/>Practice history</a>;
const dateTime=(r:Scored)=>dateLabel(r.created)+' · '+timeLabel(r.created);
function ResultPicker({label,list,current,choose}:{label:string;list:Scored[];current:Scored;choose:(id:string)=>void}){
  return <select aria-label={label} title={current.name} value={current.id} onChange={e=>choose(e.target.value)}>
    {list.map(i=><option key={i.id} value={i.id}>{dateTime(i)}{current.id===i.id?null:' · '+i.name}</option>)}</select>;
}

export function ScorePages({owner,items,progress,id}:{owner:string;items:RecordItem[];progress:boolean;id:string}){
  const all=items.filter(hasScore);
  const [kind,setKind]=useState(''),[range,setRange]=useState('');
  const [key,setKey]=useState(''),[left,pickLeft]=useState(''),[right,pickRight]=useState('');
  const [days,period]=useState(30),[metric,measure]=useState<Metric>('pitch');
  const [report,open]=useState<ScoreReport>();
  const start=all.find(r=>r.id===id);
  const pool=all.filter(r=>(!kind||typeName(r.score)===kind)&&(!range||r.score.range===range));
  const groups=[...new Map(pool.map(r=>[group(r),r])).values()].sort((a,b)=>{
    const dates=(r:Scored)=>new Set(pool.filter(x=>group(x)===group(r)).map(x=>dateLabel(x.created))).size;
    return dates(b)-dates(a);
  });
  const selected=key||(start&&pool.includes(start)&&group(start))||(groups[0]&&group(groups[0]));
  const list=pool.filter(r=>group(r)===selected);
  const initial=list.find(r=>r.id===start?.id);
  const a=list.find(r=>r.id===left)??initial??list[0];
  const others=list.filter(r=>dateLabel(r.created)!==dateLabel(a.created));
  const b=others.find(r=>r.id===right)??others[0];
  const pickA=a&&<ResultPicker label="Selected practice" list={list} current={a} choose={v=>{pickLeft(v);pickRight('')}}/>;
  const pickB=b&&<ResultPicker label="Other day" list={others} current={b} choose={pickRight}/>;
  const interval=a&&[2,3].includes(a.score.notes.length);
  const metricKey=metric==='interval'&&!interval?'pitch':metric;
  const records=progressData(list,days,metricKey);
  const data=progress?(records.items.length>=2?scoreReport(records.items,days,metricKey):null):
    b?scoreReport([a,b].sort(byTime)):null;
  if(report)return <ScorePreview data={report} owner={owner} close={()=>{open(undefined);moveTop()}}/>;
  const latest=data?.records.at(-1);
  const gaps=latest&&interval?stats(latest.score).intervals:[];
  const pos=Math.abs(gaps[1])>Math.abs(gaps[0])?1:0;
  const pair=latest?.score.notes.slice(pos,pos+2)??[];
  const focusPair=!!latest&&!progress&&interval&&Math.abs(gaps[pos])>10;
  const reportBtn=data&&<button className="pc-btn main" onClick={()=>{open(data);moveTop()}}><FileText/>View report</button>;
  return <div className="sc">{back}
    <div className="sc-between sc-title">
      <h1>{progress?'Your progress':'Compare practice days'}</h1>
      {progress?<div className="sc-tabs">{[7,30,90].map(n=><button key={n} aria-pressed={days===n} onClick={()=>period(n)}>{n} days</button>)}</div>:<div className="sc-wide">{reportBtn}</div>}
    </div>
    {!all.length?<Empty/>:<>
      <div className="sc-filters">
        {progress&&<>
          <select aria-label="Practice type" value={kind} onChange={e=>{setKind(e.target.value);setKey('');setRange('')}}>
            <option value="">All scores</option>{[...new Set(all.map(r=>typeName(r.score)))].map(t=><option key={t}>{t}</option>)}</select>
          <select aria-label="Vocal range" value={range} onChange={e=>{setRange(e.target.value);setKey('')}}>
            <option value="">All ranges</option>{[...new Set(all.filter(r=>!kind||typeName(r.score)===kind).map(r=>r.score.range))].map(t=><option key={t} value={t}>{t} range</option>)}</select>
        </>}
        <select aria-label="Exercise" value={selected} onChange={e=>{setKey(e.target.value);pickLeft('');pickRight('')}}>
          {groups.map(r=><option key={group(r)} value={group(r)}>{typeName(r.score)} · {r.score.notes.length===5?r.score.notes.slice().sort((a,b)=>a-b).map(note).join(' · '):pattern(r.score)}</option>)}
        </select>
        {!progress&&a&&<div className="sc-date">
          {!b?pickA:<>{a.created<b.created?pickA:pickB}<ArrowRight size={17}/>{a.created<b.created?pickB:pickA}</>}
        </div>}
      </div>
      {!data||!latest?<div><Empty s={a}/>{progress&&<p>Choose a longer period or another pattern to find two saved scores.</p>}</div>:progress?
        <div className="sc-panel sc-trend">
          <div className="sc-between"><select aria-label="Measure" value={metricKey} onChange={e=>measure(e.target.value as Metric)}>
            {Object.entries(metrics).map(([k,t])=>k!=='interval'||interval?<option key={k} value={k}>{t}</option>:null)}
          </select><small>{metricKey==='accuracy'?'Higher':'Lower'} is better</small></div>
          <div className="sc-stat">{[data.rows[2],data.rows[1],data.rows[0]].map(([k,v])=><span key={k}><b>{v}</b>{k}</span>)}</div>
          <Chart report={data}/>
          <div className="sc-between"><small>{data.range}</small><small>{metricKey==='accuracy'?'%':'Cents'}</small></div>
          <details><summary>View {records.items.length} saved results</summary>
            {records.items.map((r,i)=><a key={r.id} className="sc-between" href={detailPath(r.id)}>{dateTime(r)} <b>{format(records.values[i])}{metricKey==='accuracy'?'%':' cents'}</b></a>)}
          </details>
        </div>:
        <div className="sc-compare">
          <div className="sc-gain"><h2>{data.headline}</h2><p>Median error · {data.rows[1][1]} → {data.rows[1][2]}</p></div>
          <div className="sc-panel"><div className="sc-between"><h2>Pitch by note</h2><small className="sc-legend"><span>○ {data.labels[1]}</span> ● {data.labels[2]}</small></div>
            <Chart report={data}/><small>Cents from target</small>
          </div>
          <CompareTable data={data}/>
        </div>}
      {data&&latest&&<div className="sc-focus sc-between">
        <div><h2>{progress?data.headline:focusPair?'Practice '+pair.map(note).join(' → '):'Next practice'}</h2><p>{focusPair?'The interval was '+Math.abs(gaps[pos])+' cents too '+(gaps[pos]>0?'wide.':'narrow.'):data.tip}</p></div>
        <div className="sc-actions">
          {progress?<><a className="pc-btn" href={'#scores/'+latest.id}><ChartNoAxesCombined/>Compare days</a>{reportBtn}</>:<>
            {interval&&latest.score.notes.length===3&&<button className="pc-btn" onClick={()=>again(latest.score,pair)}><Piano/>Practice pair</button>}
            <button className="pc-btn" onClick={()=>again(latest.score)}><RotateCcw/>Repeat exercise</button>
            <div className="sc-small">{reportBtn}</div></>}
        </div></div>}
    </>}
  </div>;
}
