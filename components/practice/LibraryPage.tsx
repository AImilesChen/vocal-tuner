'use client';
import {useEffect,useState} from 'react';
import {ArrowLeft,ArrowUpDown,CalendarDays,ChevronDown,ChevronRight,Clock3,History,LogOut,Mic,Music2,Pencil,ChartNoAxesCombined,Plus,ShieldCheck,Trash2} from 'lucide-react';
import {SiteHeader,SiteFooter} from '../site/SiteChrome';
import {useAccount,type Profile} from '../AccountArea';
import {StripeAccountBilling} from './StripeBilling';
import {Compare} from './Compare';
import {Plot} from '../tuner/Plot';
import {cents,ending,hz} from '../tuner/pitch';
import type {NativeRouteProps} from '../native/registry';
import {Access,Sheet} from './Sheet';
import {dateLabel,detailPath,duration,label,request,timeLabel,unpack,type RecordItem} from './client';

export function LibraryPage({config,route}:NativeRouteProps){
  const {state}=useAccount();
  const account=route.path==='/account/';
  return <>
    <SiteHeader config={config} route={route}/>
    <main id="main" className="pc-page">
      {state==='loading'?<p role="status">Loading…</p>:
        typeof state==='object'&&account?<Account profile={state}/>:
        typeof state==='object'&&state.plan!=='free'?<Library key={state.user.id} owner={state.user.id}/>:
        <div className="pc-gate"><Access page={account?'My account':'Practice history'}/></div>}
    </main>
    <SiteFooter config={config} route={route}/>
  </>;
}

function Account({profile:p}:{profile:Profile}){
  const {logout,busy}=useAccount();
  const name=p.user.email.split('@')[0].split(/[._-]+/).filter(Boolean).slice(0,2);
  const pro=p.plan!=='free';
  return <>
    <h1>My account</h1>
    <div className="pc-id">
      <div className="pc-avatar" aria-hidden="true">{name.map(w=>w[0]).join('').toUpperCase()}</div>
      <div className="pc-contact">
        <h2>{name.map(w=>w[0].toUpperCase()+w.slice(1)).join(' ')} <span>{!pro?'Free':p.plan==='pro-beta'?'Pro Beta':'Pro'}</span></h2>
        <p>{p.user.email}</p>
      </div>
      <img src="/practice/profile.webp" alt=""/>
    </div>
    <div className="pc-panels">
      <section><h2>{pro?'Usage':'Free plan'}</h2>
        {pro?<>{[
          ['Monthly saves',p.limits.saved_comparisons_per_month,p.remaining.saves],
          ['Stored pitch traces',p.limits.stored_traces,p.remaining.trace_slots],
          ['Monthly reports',p.limits.reports_per_month,p.remaining.exports]
        ].map(([text,max,left])=><label key={text} className="pc-usage">
          <span>{text}<b>{Number(max)-Number(left)} / {max}</b></span>
          <progress value={Number(max)-Number(left)} max={Number(max)}/>
        </label>)}
        {p.reset_at&&<p>{p.beta_until===p.reset_at?'Beta ends':'Monthly limits reset'} {new Date(p.reset_at*1000).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})} UTC</p>}
        </>:<><p>Practice live, compare two takes and test your vocal range for free. Unsaved traces stay in this tab.</p>
          <a className="pc-btn main" href="/"><Mic/>Open tuner</a></>}
      </section>
      <nav aria-label="Account links">
        <a href="/history/"><History/>Practice history<ChevronRight/></a>
        <a href="/contact/?topic=delete"><Trash2/>Request data deletion<ChevronRight/></a>
        <a href="/privacy/"><ShieldCheck/>Privacy policy<ChevronRight/></a>
        <button type="button" disabled={busy} onClick={()=>void logout()}><LogOut/>{busy?'Signing out…':'Sign out'}<ChevronRight/></button>
      </nav>
    </div>
    <StripeAccountBilling/>
  </>;
}

function Library({owner}:{owner:string}){
  const [data,setData]=useState<RecordItem[]>();
  const [reload,retry]=useState(0);
  const [failure,fail]=useState('');
  const id=location.pathname.split('/')[2]||'';
  useEffect(()=>{
    let current=true;
    fail('');
    request<RecordItem|{items:RecordItem[]}>(owner,'GET',id).then(result=>{
      if(current)setData('items' in result?result.items:[result]);
    }).catch(e=>{if(current)fail(e.message)});
    return ()=>{current=false};
  },[id,owner,reload]);
  if(failure)return <div className="pc-empty"><h1>Practice history</h1><p role="alert">{failure}</p>
    {id&&<a href="/history/">Back to history</a>}<button className="pc-btn" onClick={()=>retry(v=>v+1)}>Retry</button></div>;
  if(!data)return <p role="status">Loading practice…</p>;
  return id?<Detail item={data[0]} owner={owner}/>:<List owner={owner} items={data}/>;
}
function List({owner,items}:{owner:string;items:RecordItem[]}){
  const [comparing,change]=useState(()=>location.hash.split('/')[0]==='#compare');
  useEffect(()=>{
    const sync=()=>change(location.hash.split('/')[0]==='#compare');
    window.addEventListener('hashchange',sync);
    return ()=>window.removeEventListener('hashchange',sync);
  },[]);
  const [day,setDay]=useState(''),[target,setTarget]=useState(''),[order,setOrder]=useState('new');
  if(comparing)return <Compare owner={owner} items={items}/>;
  const days=[...new Set(items.map(i=>dateLabel(i.created)))];
  const targets=[...new Set(items.flatMap(i=>i.takes.map(t=>t.target)))].sort();
  const seconds=items.reduce((s,i)=>s+i.seconds,0);
  const today=new Date(), yesterday=new Date();
  yesterday.setDate(today.getDate()-1);
  const groups=new Map<string,RecordItem[]>();
  for(const item of order==='new'?items:[...items].reverse()){
    const d=dateLabel(item.created);
    if((day&&d!==day)||(target&&!item.takes.some(t=>t.target===target)))continue;
    const list=groups.get(d)??[];
    list.push(item);groups.set(d,list);
  }
  return <>
    <div className="pc-heading"><h1>Practice history</h1>
      <div className="cmp-links">
        <a href="#compare" className="pc-btn"><ChartNoAxesCombined/>Compare days</a>
        <a href="/" className="pc-btn main"><Plus/>New practice</a>
      </div>
    </div>
    <div className="pc-summary">
      <div><Music2/><strong>{items.length}</strong>{items.length===1?'Practice':'Practices'}</div>
      <div><Clock3/><strong>{!seconds?'0 s':seconds<60?duration(seconds):Math.round(seconds/60)+' min'}</strong>Practice time</div>
      <div><CalendarDays/><strong>{days.length}</strong>{days.length===1?'Practice day':'Practice days'}</div>
    </div>
    {items.length>0&&<div className="pc-filter">
      <label><CalendarDays/><span>{day||'All dates'}</span><ChevronDown/>
        <select aria-label="Filter by date" value={day} onChange={e=>setDay(e.target.value)}>
          <option value="">All dates</option>{days.map(d=><option key={d}>{d}</option>)}</select>
      </label>
      <label><Music2/><span>{target?label(target):'All notes'}</span><ChevronDown/>
        <select aria-label="Filter by note" value={target} onChange={e=>setTarget(e.target.value)}>
          <option value="">All notes</option>{targets.map(n=><option value={n} key={n}>{label(n)}</option>)}</select>
      </label>
      <label><ArrowUpDown/><span>{order==='new'?'Newest first':'Oldest first'}</span><ChevronDown/>
        <select aria-label="Sort practices" value={order} onChange={e=>setOrder(e.target.value)}>
          <option value="new">Newest first</option><option value="old">Oldest first</option></select>
      </label>
    </div>}
    {!groups.size&&<div className="pc-empty"><History size={42}/><h2>{items.length?'No matching practices':'No saved practices yet'}</h2>
      {items.length?<button className="pc-btn" onClick={()=>{setDay('');setTarget('')}}>Clear filters</button>:
        <p>Record two takes and choose Save practice to see them here.</p>}</div>}
    {[...groups].map(([d,rows])=><section key={d} className="pc-group">
      <h2>{d===dateLabel(+today)?'Today':d===dateLabel(+yesterday)?'Yesterday':d}</h2>
      {rows.map(item=><a className="pc-record" key={item.id} href={detailPath(item.id)}>
        <div><strong>{item.name}</strong><time>{timeLabel(item.created)}</time></div>
        <Plot mini label="Pitch traces" lines={item.takes.map((t,i)=>({key:String(i+1),points:unpack(t).points,stopped:true}))}/>
        <div><span>{duration(item.seconds)}</span><span>2 takes</span></div><ChevronRight/>
      </a>)}
    </section>)}
  </>;
}
function Detail({item,owner}:{item:RecordItem;owner:string}){
  const [name,setName]=useState(item.name),[draft,setDraft]=useState(item.name);
  const [panel,show]=useState<'rename'|'delete'|null>(null);
  const [pending,wait]=useState(false),[error,fail]=useState('');
  const [hidden,hide]=useState(-1);
  const takes=item.takes.map(unpack);
  const lines=takes.map((t,i)=>({key:String(i+1),points:t.points,stopped:true}));
  const pitch=takes.map(t=>ending(t.points));
  const delta=takes.map((t,i)=>pitch[i]===null?null:cents(pitch[i],t.target));
  const next=takes[hidden===0?1:0].target;
  const close=()=>{show(null);fail('')};
  async function update(){
    if(pending)return;
    fail('');wait(true);
    try{
      if(panel==='delete'){
        await request(owner,'DELETE',item.id);
        location.replace('/history/');
      }else{
        const result=await request<{name:string}>(owner,'PATCH',item.id,{name:draft.trim()});
        setName(result.name);close();
      }
    }catch(e){fail((e as Error).message)}finally{wait(false)}
  }
  return <div className="pc-detail">
    <a className="pc-return" href="/history/"><ArrowLeft/>Practice history</a>
    <div className="pc-heading">
      <h1>{name}</h1><button aria-label="Rename practice" onClick={()=>{setDraft(name);show('rename')}}><Pencil/></button>
      <button aria-label="Delete practice" title="Delete practice" onClick={()=>show('delete')}><Trash2/></button>
    </div>
    <p>{dateLabel(item.created)} · {timeLabel(item.created)}</p>
    <div className="pc-legend">{lines.map((line,i)=><label key={line.key}>
      <input type="checkbox" checked={hidden!==i} onChange={()=>hide(hidden===i?-1:i)}/>Take {i+1}
    </label>)}</div>
    <Plot lines={lines.filter((_,i)=>i!==hidden)} label="Saved pitch comparison"/>
    <table><thead><tr><th>Metric</th><th>Take 1</th><th>Take 2</th></tr></thead><tbody>
      <tr><th>Target note</th>{takes.map((take,i)=><td key={i}>{label(take.target)}</td>)}</tr>
      <tr><th>Duration</th>{takes.map((take,i)=><td key={i}>{take.duration.toFixed(1)} s</td>)}</tr>
      <tr><th>Ending pitch</th>{pitch.map((m,i)=><td key={i}>{m===null?'—':+hz(m).toFixed(1)+' Hz'}</td>)}</tr>
      <tr><th>Deviation</th>{delta.map((v,i)=><td key={i} className={v===0?'on':''}>{v===null?'—':(v>0?'+':'')+v+' cents'}</td>)}</tr>
    </tbody></table>
    <a href={next==='nearest'?'/':'/?target='+encodeURIComponent(next)} className="pc-btn main"><Mic/>Practice again</a>
    {panel&&<Sheet title={panel==='delete'?'Delete practice':'Rename practice'} close={close} busy={pending}>
      <form className="pc-body" onSubmit={e=>{e.preventDefault();void update()}}>
        <h2>{panel==='delete'?'Delete practice?':'Rename practice'}</h2>
        {panel==='delete'?<p>Both pitch traces will be removed permanently. This won’t restore a monthly save.</p>:
          <label>Practice name<input value={draft} maxLength={80} required onChange={e=>setDraft(e.target.value)}/></label>}
        {error&&<p role="alert">{error}</p>}
        <div className="pc-row">
          <button className="pc-btn" type="button" disabled={pending} onClick={close}>Cancel</button>
          <button className={'pc-btn '+(panel==='delete'?'danger':'main')} disabled={pending||(panel==='rename'&&!draft.trim())}>
            {pending?'Working…':panel==='delete'?'Delete':'Save changes'}
          </button>
        </div>
      </form>
    </Sheet>}
  </div>;
}
