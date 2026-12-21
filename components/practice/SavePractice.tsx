'use client';
import {useState} from 'react';
import {Bookmark,Check,ShieldCheck} from 'lucide-react';
import {useAccount} from '../AccountArea';
import {Plot} from '../tuner/Plot';
import type {Trace} from '../tuner/pitch';
import {detailPath,duration,label,pack,request,type Pair} from './client';
import {Sheet,Access} from './Sheet';

// A retake creates a new pair. Undo restores the original key, including after a lost reply.
const requests=new WeakMap<Record<string,Trace>,Map<string,{id:string;saved:boolean}>>();
function entry(traces:Record<string,Trace>,owner:string){
  const map=requests.get(traces)??new Map();
  if(!map.has(owner))map.set(owner,{id:crypto.randomUUID(),saved:false});
  requests.set(traces,map);
  return map.get(owner)!;
}

export function SavePractice({traces}:{traces:Record<string,Trace>}){
  const auth=useAccount(),state=auth.state;
  const profile=typeof state==='object'?state:null;
  const [open,setOpen]=useState(false);
  const saved=profile&&requests.get(traces)?.get(profile.user.id);
  const close=()=>setOpen(false);
  return <>
    <button type="button" className="primary pc-save" disabled={state==='loading'} aria-haspopup={saved?.saved?undefined:'dialog'}
      onClick={()=>saved?.saved?location.assign(detailPath(saved.id)):setOpen(true)}>
      {saved?.saved?<><Check/>Saved · View</>:<><Bookmark/>Save practice</>}
    </button>
    {open&&(profile&&profile.plan!=='free'?
      <SaveForm key={profile.user.id} owner={profile.user.id} traces={traces} close={close}/>:
      <Sheet title={profile?'Save with Pro':'Sign in to continue'} close={close}><Access close={close} keep/></Sheet>)}
  </>;
}
function SaveForm({traces,owner,close}:{traces:Record<string,Trace>;owner:string;close:()=>void}){
  const {refresh}=useAccount();
  const takes:Pair=[traces['1'],traces['2']];
  const target=[...new Set(takes.map(t=>label(t.target)))].join(' / ');
  const [name,rename]=useState(target==='Free singing'?target:target+' warm-up');
  const [busy,sending]=useState(false),[error,fail]=useState('');
  const long=takes.some(t=>t.duration>300||t.points.length>16000);
  async function submit(){
    if(busy||!name.trim()||long)return;
    const item=entry(traces,owner);
    sending(true);fail('');
    try{
      await request(owner,'POST','',{id:item.id,name:name.trim(),takes:takes.map(pack)});
      item.saved=true;
      close();void refresh();
    }catch(e){fail((e as Error).message);sending(false)}
  }
  return <Sheet title="Save practice" busy={busy} close={close}>
    <form className="pc-body" onSubmit={e=>{e.preventDefault();void submit()}}>
      <h2>Save practice</h2>
      <label>Practice name<input required maxLength={80} value={name} disabled={busy} onChange={e=>rename(e.target.value)}/></label>
      <div className="pc-preview">
        <strong>{target}　·　2 takes　·　{duration(takes[0].duration+takes[1].duration)} total</strong>
        <Plot lines={takes.map((t,i)=>({key:String(i+1),points:t.points,stopped:true}))} label="Pitch comparison"/>
      </div>
      <p><ShieldCheck/>Only pitch data is saved. No audio.</p>
      {(error||long)&&<p role="alert">{long?'Saving supports up to 5 minutes per take. Your traces are still in this tab.':error}</p>}
      <div className="pc-row">
        <button type="button" className="pc-btn" disabled={busy} onClick={close}>Cancel</button>
        <button className="pc-btn main" disabled={busy||!name.trim()||long}><Bookmark/>{busy?'Saving…':'Save practice'}</button>
      </div>
    </form>
  </Sheet>;
}
