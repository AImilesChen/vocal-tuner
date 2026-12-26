'use client';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,Download,File,ShieldCheck} from 'lucide-react';
import {useAccount} from '../AccountArea';
import {request} from './client';
import type {Comparison} from './comparison';
import {scorePaper,scorePDF} from './scorePaper';
import type {ScoreReport} from './scoreData';
import {paper,createReport} from './paper';

export function Report({owner,data,back,options}:{owner?:string;data:Comparison|ScoreReport;back:()=>void;options?:React.ReactNode}){
  const scored='request' in data;
  const {state,refresh}=useAccount();
  const canvas=useRef<HTMLCanvasElement>(null);
  const [logo,setLogo]=useState<HTMLImageElement>();
  const [busy,wait]=useState(false),[error,fail]=useState('');
  const [remaining,setRemaining]=useState<number>();
  const [url,link]=useState('');
  const mounted=useRef(true);
  const file='Vocal-Tuner-'+(scored?data.request.kind:data.target.replace('♯','-sharp'))+'-practice.pdf';
  useEffect(()=>{
    mounted.current=true;
    const image=new Image();image.src='/brand/logo.svg';
    Promise.all([image.decode(),document.fonts.load('700 36px "Barlow Condensed"'),document.fonts.ready]).then(()=>{
      if(!canvas.current)return;
      if(scored)scorePaper(canvas.current,image,data,2);else paper(canvas.current,image,data,2);setLogo(image);
    }).catch(()=>fail('Preview unavailable. Go back and reopen the report.'));
    return ()=>{mounted.current=false};
  },[data]);
  useEffect(()=>()=>{if(url)URL.revokeObjectURL(url)},[url]);
  async function download(){
    if(!owner||!logo||busy)return;
    wait(true);fail('');
    try{
      const pdf=await (scored?scorePDF(data,logo):createReport(data,logo));
      if(!mounted.current)return;
      const receipt=await request<{remaining:number}>(owner,'POST','export',{
        ...(scored?{report:data.request}:{pair:data.pair}),zone:Intl.DateTimeFormat().resolvedOptions().timeZone
      });
      if(!mounted.current)return;
      setRemaining(receipt.remaining);
      const href=URL.createObjectURL(pdf);
      link(href);
      const anchor=document.createElement('a');
      anchor.href=href;anchor.download=file;
      document.body.appendChild(anchor);anchor.click();anchor.remove();
      void refresh();
    }catch(e){fail((e as Error).message||'Could not prepare your PDF. Please try again.')}
    finally{wait(false)}
  }
  if(owner&&typeof state!=='object')return null;
  const profile=typeof state==='object'?state:null;
  const left=remaining??profile?.remaining.exports??0;
  return <div className="cmp cmp-report">
    <div className="cmp-intro">
      <button className="cmp-back" disabled={busy} onClick={back}><ArrowLeft/>{scored?'Back':'Comparison'}</button>
      <h1 tabIndex={-1}>{owner?'Report preview':'Sample report'}</h1>
      <p>{data.title} · {data.range}</p>
    </div>
    <figure>
      <canvas ref={canvas} aria-label={'Practice report for '+data.range+'. '+(scored?data.headline:data.change.join(' '))} role="img"/>
      <figcaption>1 / 1</figcaption>
    </figure>
    <div className="cmp-actions">
      {options}
      <div><span><File/>PDF · 1 page</span><span><ShieldCheck/><span><span>Pitch data only. </span>No audio.</span></span></div>
      {error&&<p role="alert">{error}</p>}
      {!owner?<a className="pc-btn main" href="/pricing/">Explore Pro</a>:url?<a className="pc-btn main" href={url} download={file}><Download/>Download again</a>:
        <button className="pc-btn main" disabled={busy||!logo} onClick={download}>
          <Download/>{busy?'Preparing PDF…':'Download PDF'}
        </button>}
      {owner&&<p role="status">{left} of {profile?.limits.reports_per_month} exports left this month{left===0&&<><br/>Previously exported reports are still available.</>}</p>}
    </div>
  </div>;
}
