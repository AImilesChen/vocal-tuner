'use client';
import {useState} from 'react';
import {ArrowDownRight,ArrowUpRight,Bookmark,Check,ShieldCheck} from 'lucide-react';
import {useAccount} from '../AccountArea';
import {Sheet,Access} from './Sheet';
import {detailPath,request,type Score} from './client';
import {note} from '../tuner/pitch';
import {summary,inTune} from '../matching/round';
import {tint} from '../matching/Instruments';

const saves=new WeakMap<Score['answers'],Map<string,{id:string;saved:boolean}>>();
export function Chips({data}:{data:Pick<Score,'notes'|'answers'>}){
  return <div className="sc-chips">{data.notes.map((n,i)=>{
    const d=data.answers[i].cents,Icon=inTune(d)?Check:d<0?ArrowDownRight:ArrowUpRight;
    return <b key={n} style={{color:tint(d)}}><Icon size={15}/>{note(n)}</b>;
  })}</div>;
}

export function SaveScore({data,disabled=false}:{data:Omit<Score,'v'>&{seconds:number};disabled?:boolean}){
  const {state,refresh}=useAccount();
  const [open,setOpen]=useState(false);
  const [busy,wait]=useState(false),[error,fail]=useState('');
  const {answers,notes,range,first,seconds}=data;
  const n=notes.length;
  const title=['','Single note','Two notes','Three notes','','Five-note test'][n];
  const [name,rename]=useState(n===5?range+' pitch check':title+' · '+notes.map(note).join(' → '));
  const {hits,median}=summary(answers);
  const user=typeof state==='object'?state:null,owner=user?.user.id;
  const saved=owner?saves.get(answers)?.get(owner):undefined;
  const close=()=>setOpen(false);
  async function save(){
    if(!owner||busy||!name.trim())return;
    const map=saves.get(answers)??new Map();
    saves.set(answers,map);
    const item=map.get(owner)??{id:crypto.randomUUID(),saved:false};
    map.set(owner,item);
    wait(true);fail('');
    try{
      await request(owner,'POST','',{id:item.id,name:name.trim(),seconds,score:{
        v:1,notes,range,pitches:answers.map(a=>a.pitch),first:first?.map(a=>a.pitch)
      }});
      item.saved=true;close();void refresh();
    }catch(e){fail((e as Error).message)}finally{wait(false)}
  }
  return <>
    <button className={n===5?'pm-primary':'mg-primary'} disabled={disabled||state==='loading'||busy}
      onClick={()=>saved?.saved?location.assign(detailPath(saved.id)):setOpen(true)}>
      {saved?.saved?<><Check/>Saved · View</>:<><Bookmark/>Save practice</>}
    </button>
    {open&&<Sheet title={user?'Save practice':'Sign in to continue'} busy={busy} close={close}>
      {!user||user.plan==='free'?<Access keep close={close}/>:<form className="pc-body sc-save" onSubmit={e=>{e.preventDefault();void save()}}>
        <h2><Bookmark/> Save practice</h2>
        <label>Practice name<input value={name} maxLength={80} required disabled={busy} onChange={e=>rename(e.target.value)}/></label>
        <div className="sc-savecard"><div><b>{title}</b><span>{range} range</span></div>
          <Chips data={data}/>
          <div className="sc-stat"><span><b>{hits} / {n}</b>In tune</span><span><b>{median} cents</b>Median error</span></div>
          {first&&<small>First round · {summary(first).hits} / 5</small>}
        </div>
        <p><ShieldCheck/> Only pitch results are saved. No audio.</p>
        {error&&<p role="alert">{error}</p>}
        <div className="pc-row"><button type="button" className="pc-btn" onClick={close} disabled={busy}>Cancel</button>
          <button className="pc-btn main" disabled={busy||!name.trim()||!user.remaining.saves||!user.remaining.trace_slots}><Bookmark/>{busy?'Saving…':'Save practice'}</button></div>
        <small>{!user.remaining.trace_slots?'Library full. Remove a practice to make space.':user.remaining.saves?
          'Uses 1 of your '+user.remaining.saves+' remaining saves this month.':'Monthly save limit reached. Check My account for the reset date.'}</small>
      </form>}
    </Sheet>}
  </>;
}
