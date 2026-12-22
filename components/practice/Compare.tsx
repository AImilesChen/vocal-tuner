'use client';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,ArrowRightLeft,Eye,CalendarDays,Check,ChevronDown,Crosshair,FileText,Music2,TrendingUp} from 'lucide-react';
import {Plot} from '../tuner/Plot';
import {dateLabel,request,timeLabel,unpack,type RecordItem} from './client';
import {compare,plot,type Choice,type Comparison} from './comparison';
import {Report} from './Report';

function notesFor(item:RecordItem){
  return item.takes.map(t=>t.target).filter(n=>n!=='nearest');
}
function eligible(items:RecordItem[]){
  const days=new Map<string,Set<string>>();
  for(const item of items)for(const note of notesFor(item)){
    if(!days.has(note))days.set(note,new Set());
    days.get(note)!.add(dateLabel(item.created));
  }
  return [...days.keys()].sort((a,b)=>(days.get(b)!.size>1?1:0)-(days.get(a)!.size>1?1:0));
}
function go(view:''|'results'|'report'=''){
  location.hash=view?'compare/'+view:'compare';
}
const back=<a className="cmp-back" href="/history/"><ArrowLeft/>Practice history</a>;

export function Compare({owner,items}:{owner:string;items:RecordItem[]}){
  const notes=eligible(items);
  const [note,setNote]=useState(notes[0]??'');
  const [picks,select]=useState<Choice[]>([]);
  const [date,filter]=useState('');
  const [error,fail]=useState(''),[busy,wait]=useState(false);
  const [result,setResult]=useState<Comparison>();
  const [view,setView]=useState('#compare');
  const current=useRef(true);
  useEffect(()=>{
    current.current=true;
    // Reloading a private comparison should take the user back to the picker.
    if(location.hash!=='#compare')history.replaceState(history.state,'','#compare');
    const sync=()=>setView(location.hash);
    window.addEventListener('hashchange',sync);
    return ()=>{current.current=false;window.removeEventListener('hashchange',sync)};
  },[]);
  useEffect(()=>{
    window.scrollTo(0,0);
    document.querySelector<HTMLElement>('.cmp h1')?.focus({preventScroll:true});
  },[view]);
  const byNote=items.filter(item=>notesFor(item).includes(note));
  const days=[...new Set(byNote.map(i=>dateLabel(i.created)))];
  const dayOf=(id:string)=>dateLabel(items.find(i=>i.id===id)!.created);
  function toggle(item:RecordItem){
    fail('');setResult(undefined);
    if(picks.some(p=>p.id===item.id))return select(picks.filter(p=>p.id!==item.id));
    if(picks.length===2)return fail('Deselect a take before choosing another.');
    if(picks.some(p=>dayOf(p.id)===dateLabel(item.created)))return fail('Choose your second take from a different day.');
    select([...picks,{id:item.id,take:item.takes[1].target===note?1:0}]);
  }
  async function submit(){
    if(busy||picks.length!==2)return;
    fail('');wait(true);
    try{
      const pair=await Promise.all(picks.map(async p=>({item:await request<RecordItem>(owner,'GET',p.id),take:p.take})));
      if(current.current){setResult(compare(pair));go('results')}
    }catch(e){fail((e as Error).message)}finally{wait(false)}
  }
  if(result&&view==='#compare/report')return <Report owner={owner} data={result} back={()=>go('results')}/>;
  if(result&&view==='#compare/results')return <Results data={result}/>;
  return <div className="cmp cmp-picker">
    {back}
    <div className="cmp-heading">
      <h1 tabIndex={-1}>Compare practices</h1>
      <a href="/history/">Cancel</a>
    </div>
    {notes.length===0?<div className="pc-empty">
      <Music2 size={40}/><h2>Start with a target note</h2>
      <p>Save the same target note on two different days to compare your pitch. Free singing has no fixed target.</p>
      <a href="/?target=A4" className="pc-btn main">Practice A4</a>
    </div>:<>
      <div className="pc-filter">
        <label><CalendarDays/><span>{date||'All dates'}</span><ChevronDown/>
          <select disabled={busy} value={date} aria-label="Filter by date" onChange={e=>filter(e.target.value)}>
            <option value="">All dates</option>{days.map(d=><option key={d}>{d}</option>)}</select>
        </label>
        <label><Music2/><span>{note}</span><ChevronDown/>
          <select disabled={busy} value={note} aria-label="Target note" onChange={e=>{
            setNote(e.target.value);select([]);filter('');setResult(undefined);fail('');
          }}>{notes.map(n=><option key={n}>{n}</option>)}</select>
        </label>
      </div>
      {days.length===1&&<p className="cmp-tip">Save another <a href={'/?target='+encodeURIComponent(note)}>{note} practice</a> on a different day to compare.</p>}
      {days.filter(d=>!date||date===d).map(d=><section className="pc-group" key={d}>
        <h2>{d}</h2>
        {byNote.filter(item=>dateLabel(item.created)===d).map(item=>{
          const choice=picks.find(p=>p.id===item.id);
          const name=item.name+' · '+d+' · '+timeLabel(item.created);
          return <div className="cmp-line" key={item.id}>
            <label>
              <span className="cmp-check"><input type="checkbox" aria-label={name} checked={!!choice} disabled={busy} onChange={()=>toggle(item)}/><Check aria-hidden="true"/></span>
              <span className="cmp-name"><strong title={item.name}>{item.name}</strong><time>{timeLabel(item.created)}</time></span>
              <Plot mini label="Pitch traces" lines={item.takes.map((t,i)=>({key:String(i+1),points:unpack(t).points,stopped:true}))}/>
            </label>
            {choice?<label className="cmp-take">
              <select aria-label={'Take for '+name} value={choice.take} disabled={busy}
                onChange={e=>{setResult(undefined);select(picks.map(p=>p===choice?{...p,take:Number(e.target.value)}:p))}}>
                {item.takes.map((t,i)=>t.target===note?<option key={i} value={i}>Take {i+1}</option>:null)}
              </select><ChevronDown/>
            </label>:<span>{notesFor(item).filter(n=>n===note).length===2?'2 takes':'1 take'}</span>}
          </div>
        })}
      </section>)}
      <div className="cmp-space"/><div className="cmp-bar">
        {error&&<p role="alert">{error}</p>}
        {date&&picks.some(p=>dayOf(p.id)!==date)&&<button className="cmp-show" onClick={()=>filter('')}>Show selected dates</button>}
        <strong aria-live="polite">{picks.length} selected</strong>
        <button className="pc-btn main" disabled={busy||picks.length!==2} onClick={submit}>
          <TrendingUp/>{busy?'Loading…':'Compare takes'}
        </button>
      </div>
    </>}
  </div>;
}

export function Results({data,sample=false}:{data:Comparison;sample?:boolean}){
  const chart=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const c=chart.current!,ctx=c.getContext('2d')!;
    function redraw(){
      const {width,height}=c.getBoundingClientRect();
      const scale=Math.min(devicePixelRatio||1,3);
      c.width=Math.round(width*scale);c.height=Math.round(height*scale);
      ctx.scale(scale,scale);plot(ctx,data,width,height);
    }
    const observer=new ResizeObserver(redraw);
    observer.observe(c);
    return ()=>observer.disconnect();
  },[data]);
  const closer=Math.abs(data.lines[1].delta)<Math.abs(data.lines[0].delta);
  const preview=<button className={'pc-btn'+(sample?'':' main')} onClick={()=>{
    if(sample)location.hash='sample/report';
    else go('report');
  }}><FileText/>{sample?'Preview sample report':'Preview report'}</button>;
  const explore=<a className="pc-btn main" href="/pricing/">Explore Pro<ArrowRight/></a>;
  return <div className="cmp ph ph-results">
    {back}
    <div className="ph-title">
      <div className="ph-row">
        <h1 tabIndex={-1}>{data.title}</h1>
        {sample&&<span className="ph-sample"><Eye size={16}/>Sample comparison</span>}
      </div>
      {sample?<div className="ph-wide">{explore}</div>:
        <button className="pc-btn" onClick={()=>go()}><ArrowRightLeft/>Change takes</button>}
    </div>
    <p className="ph-intro">{data.subtitle} · {data.range}</p>
    <section className="ph-chart">
      <div className="ph-sub">
        <h2>Pitch deviation <small>(cents)</small></h2>
        <div className="ph-key">{data.lines.map(line=><span key={line.legend}>{line.legend}</span>)}</div>
      </div>
      <canvas ref={chart} aria-label={'Pitch deviation in cents over time for '+data.lines.map(l=>l.legend).join(' and ')} role="img"/>
    </section>
    <div className="ph-insight">
      <span className="ph-tile"><Crosshair/></span>
      <h2><b>{data.change[0]}</b> {data.change[1]}</h2>
      <div className="ph-wide">{preview}</div>
    </div>
    <table><thead><tr><th>Metric</th>{data.labels.map(l=><th key={l}>{l}</th>)}</tr></thead>
      <tbody>{data.rows.map(([metric,...values])=><tr key={metric}><th scope="row">{metric}</th>
        {values.map((v,i)=><td key={i} className={i===1&&closer?'ph-better':undefined}>{v}</td>)}
      </tr>)}</tbody>
    </table>
    <div className="ph-small ph-bottom">{preview}{sample&&explore}</div>
  </div>;
}
