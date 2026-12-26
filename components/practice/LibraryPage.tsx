'use client';
import {useEffect,useState} from 'react';
import {ArrowLeft,ArrowUpDown,ChevronDown,ChevronRight,History,LogOut,Mic,Music2,Pencil,ChartNoAxesCombined,Plus,ShieldCheck,Trash2} from 'lucide-react';
import {SavedInsights} from './SavedInsights';
import {PublicTracker,TrackerSummary} from '../native/TrackerPage';
import {SiteHeader,SiteFooter} from '../site/SiteChrome';
import {useAccount,type Profile} from '../AccountArea';
import {StripeAccountBilling} from './StripeBilling';
import {FirstPractice,HistoryRow,HistoryTitle,SampleHistory,TakeKey} from './History';
import {ScoreRow,ScoreDetail,ScorePages,ScorePreview} from './Scores';
import {hasScore,since,type ScoreReport} from './scoreData';
import {note} from '../tuner/pitch';
import {Compare} from './Compare';
import {Plot} from '../tuner/Plot';
import {cents,ending,hz} from '../tuner/pitch';
import type {NativeRouteProps} from '../native/registry';
import {Access,Sheet} from './Sheet';
import {dateLabel,label,request,timeLabel,unpack,type RecordItem} from './client';

export function LibraryPage({config,route}:NativeRouteProps){
  const {state}=useAccount();
  const account=route.path==='/account/';
  const [sample,setSample]=useState(false);
  useEffect(()=>{
    if(account)return;
    const sync=()=>setSample(location.pathname==='/history/'&&['#sample','#sample/report'].includes(location.hash));
    sync();
    window.addEventListener('hashchange',sync);
    return ()=>window.removeEventListener('hashchange',sync);
  },[account]);
  const root=!account&&!sample&&(state==='guest'||typeof state==='object')&&location.pathname==='/history/';
  const tracker=root&&(state==='guest'||typeof state==='object'&&state.plan==='free');
  return <>
    <SiteHeader config={config} route={route}/>
    <main id="main" className={tracker?'tr-main':'pc-page'}>
      {sample?<SampleHistory/>:state==='loading'?<p role="status">Loading…</p>:
        typeof state==='object'&&account?<Account profile={state}/>:
        tracker?<PublicTracker guest={state==='guest'} member={state!=='guest'}/>:
        typeof state==='object'&&state.plan==='free'?<SampleHistory/>:
        typeof state==='object'?<Library key={state.user.id} owner={state.user.id}/>:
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
          ['Stored practices',p.limits.stored_traces/2,p.remaining.trace_slots/2],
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
  const [hash,change]=useState(()=>location.hash);
  const [mode,setMode]=useState('All practices'),[range,setRange]=useState(''),[size,setSize]=useState('');
  const [picker,pick]=useState(false);
  const [expanded,expand]=useState(false);
  const [report,preview]=useState<ScoreReport>();
  const [page,key]=hash.split('/');
  useEffect(()=>{
    const sync=()=>{preview(undefined);change(location.hash);window.scrollTo(0,0)};
    window.addEventListener('hashchange',sync);
    return ()=>window.removeEventListener('hashchange',sync);
  },[]);
  const [day,setDay]=useState(''),[target,setTarget]=useState(''),[order,setOrder]=useState('new');
  if(!items.length)return <FirstPractice><div className="tracker"><TrackerSummary items={[]} end={Date.now()}/></div></FirstPractice>;
  const tuner=items.filter(i=>!i.score);
  if(page==='#compare')return <Compare owner={owner} items={tuner}/>;
  if(page==='#scores'||page==='#progress')return <ScorePages key={hash} items={items} owner={owner} id={key} progress={page==='#progress'}/>;
  const notes=(i:RecordItem)=>i.score?i.score.notes.map(note):i.takes.map(t=>t.target);
  const type=(i:RecordItem)=>!i.score?'Vocal Tuner':i.score.notes.length===5?'Pitch Test':'Piano';
  const modes=['All practices','Vocal Tuner','Pitch Test','Piano'];
  const recent=['7','30','90'].includes(day)?since(Number(day)):0;
  const days=[...new Set(items.map(i=>dateLabel(i.created)))];
  const targets=[...new Set(items.flatMap(notes))].sort();
  const today=new Date(), yesterday=new Date();
  yesterday.setDate(today.getDate()-1);
  const groups=new Map<string,RecordItem[]>();
  for(const item of order==='new'?items:[...items].reverse()){
    const d=dateLabel(item.created);
    if((recent?item.created<recent:day&&d!==day)||(target&&!notes(item).includes(target)))continue;
    if(mode!==modes[0]&&type(item)!==mode||range&&item.score?.range!==range||size&&item.score?.notes.length!==Number(size))continue;
    const list=groups.get(d)??[];
    list.push(item);groups.set(d,list);
  }
  const filtered=[...groups.values()].flat();
  const shown=expanded?filtered:filtered.slice(0,5);
  return <>
    {report&&<ScorePreview data={report} owner={owner} close={()=>{
      preview(undefined);
      requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>('.tr-report-copy .tr-btn')?.focus());
    }}/>}
    <div className="ph ph-library" hidden={!!report}>
    <div className="ph-title">
      <HistoryTitle/>
      <div className="ph-actions">
        <a href="#progress" className="pc-btn"><ChartNoAxesCombined/>Progress</a>
        <button onClick={()=>pick(true)} className="pc-btn main"><Plus/>New practice</button>
        {picker&&<Sheet title="New practice" close={()=>pick(false)}><div className="pc-body"><h2>New practice</h2>
          <a href="/" className="pc-btn"><Mic/>Vocal Tuner</a>
          <a href="/pitch-matching-test/" className="pc-btn main"><Music2/>Pitch Matching Test</a>
          <a href="/pitch-matching-test/#pitch-exercises" className="pc-btn">Piano practice</a>
        </div></Sheet>}
      </div>
    </div>
    <div className="tracker tr-overview"><TrackerSummary items={filtered} end={Date.now()}/></div>
    <div className="sc-between sc-tools">
      <div className="sc-tabs">{modes.map(t=><button key={t} aria-pressed={mode===t} onClick={()=>{setMode(t);setRange('');setSize('');setTarget('')}}>{t}</button>)}</div>
      <div className="sc-filters">
        <select aria-label="Filter by date" value={day} onChange={e=>setDay(e.target.value)}>
          <option value="">All dates</option>{[7,30,90].map(d=><option key={d} value={d}>Last {d} days</option>)}{days.map(d=><option key={d}>{d}</option>)}</select>
        {mode==='Piano'&&<select aria-label="Piano pattern" value={size} onChange={e=>setSize(e.target.value)}>
          <option value="">All patterns</option><option value="1">Single note</option><option value="2">Two notes</option><option value="3">Three notes</option></select>}
        {mode!=='Vocal Tuner'&&<select aria-label="Filter by range" value={range} onChange={e=>setRange(e.target.value)}>
          <option value="">All ranges</option>{[...new Set(items.filter(hasScore).map(i=>i.score.range))].map(t=><option key={t} value={t}>{t} range</option>)}</select>}
      </div>
    </div>
    <div className="sc-extra"><div className="pc-filter">
      <label><Music2/><span>{target?label(target):'All notes'}</span><ChevronDown/>
        <select aria-label="Filter by note" value={target} onChange={e=>setTarget(e.target.value)}>
          <option value="">All notes</option>{targets.map(n=><option value={n} key={n}>{label(n)}</option>)}</select>
      </label>
      <label><ArrowUpDown/><span>{order==='new'?'Newest first':'Oldest first'}</span><ChevronDown/>
        <select aria-label="Sort practices" value={order} onChange={e=>setOrder(e.target.value)}>
          <option value="new">Newest first</option><option value="old">Oldest first</option></select>
      </label>
    </div>
    <div className="sc-links">
      {mode!=='Vocal Tuner'&&filtered.some(hasScore)&&<a href={'#scores/'+(filtered.find(hasScore)?.id??'')}>Compare scores <ChevronRight/></a>}
      {tuner.length>0&&(mode==='Vocal Tuner'||mode===modes[0])&&<a href="#compare">Compare tuner days <ChevronRight/></a>}
    </div></div>
    {!groups.size&&<div className="pc-empty"><History size={42}/><h2>No matching practices</h2>
      <button className="pc-btn" onClick={()=>{setDay('');setTarget('');setRange('');setSize('');setMode(modes[0])}}>Clear filters</button></div>}
    {[...groups].map(([d,rows],i)=>shown.includes(rows[0])&&<section key={d} className="ph-group">
      <div className="ph-sub">
        <h2>{d===dateLabel(+today)?'Today':d===dateLabel(+yesterday)?'Yesterday':d}</h2>
        {i===0&&tuner.length>0&&(mode===modes[0]||mode==="Vocal Tuner")&&<TakeKey/>}
      </div>
      {rows.filter(r=>shown.includes(r)).map(item=>hasScore(item)?<ScoreRow key={item.id} item={item}/>:<HistoryRow key={item.id} item={item}/>)}
    </section>)}
    <div className="tracker tr-private">
      {filtered.length>5&&<div className="tr-actions tr-browse">
        <button aria-expanded={expanded} onClick={()=>expand(v=>!v)}>{expanded?'Show less':'Show all '+filtered.length}</button>
      </div>}
      {filtered.length>0&&<SavedInsights key={[mode,range,size,day,target].join('|')} items={filtered} preview={data=>{
        preview(data);
        requestAnimationFrame(()=>document.querySelector<HTMLElement>('.cmp-intro h1')?.focus());
      }}/>}
    </div>
    </div>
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
  const next=takes[hidden===0?1:0]?.target;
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
  const dialog=panel&&<Sheet title={panel==='delete'?'Delete practice':'Rename practice'} close={close} busy={pending}>
      <form className="pc-body" onSubmit={e=>{e.preventDefault();void update()}}>
        <h2>{panel==='delete'?'Delete practice?':'Rename practice'}</h2>
        {panel==='delete'?<p>{item.score?'This score':'Both pitch traces'} will be removed permanently. This won’t restore a monthly save.</p>:
          <label>Practice name<input value={draft} maxLength={80} required onChange={e=>setDraft(e.target.value)}/></label>}
        {error&&<p role="alert">{error}</p>}
        <div className="pc-row">
          <button className="pc-btn" type="button" disabled={pending} onClick={close}>Cancel</button>
          <button className={'pc-btn '+(panel==='delete'?'danger':'main')} disabled={pending||(panel==='rename'&&!draft.trim())}>
            {pending?'Working…':panel==='delete'?'Delete':'Save changes'}
          </button>
        </div>
      </form>
    </Sheet>;
  if(hasScore(item))return <><ScoreDetail item={{...item,name}} owner={owner} edit={<div className="sc-edit"><button aria-label="Rename practice" onClick={()=>{setDraft(name);show('rename')}}><Pencil/></button>
      <button aria-label="Delete practice" title="Delete practice" onClick={()=>show('delete')}><Trash2/></button></div>}/>{dialog}</>;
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
    {dialog}
  </div>;
}
