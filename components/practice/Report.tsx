'use client';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,Download,File,ShieldCheck} from 'lucide-react';
import {useAccount} from '../AccountArea';
import {request} from './client';
import type {Comparison} from './comparison';
import {paper,createReport} from './paper';

export function Report({owner,data,back}:{owner:string;data:Comparison;back:()=>void}){
  const {state,refresh}=useAccount();
  const canvas=useRef<HTMLCanvasElement>(null);
  const [logo,setLogo]=useState<HTMLImageElement>();
  const [busy,wait]=useState(false),[error,fail]=useState('');
  const [remaining,setRemaining]=useState<number>();
  const [url,link]=useState('');
  const mounted=useRef(true);
  const file='Vocal-Tuner-'+data.target.replace('♯','-sharp')+'-practice.pdf';
  useEffect(()=>{
    mounted.current=true;
    const image=new Image();image.src='/brand/logo.svg';
    Promise.all([image.decode(),document.fonts.load('700 36px "Barlow Condensed"'),document.fonts.ready]).then(()=>{
      if(!canvas.current)return;
      paper(canvas.current,image,data,2);setLogo(image);
    }).catch(()=>fail('Preview unavailable. Go back and reopen the report.'));
    return ()=>{mounted.current=false};
  },[data]);
  useEffect(()=>()=>{if(url)URL.revokeObjectURL(url)},[url]);
  async function download(){
    if(!logo||busy)return;
    wait(true);fail('');
    try{
      const pdf=await createReport(data,logo);
      if(!mounted.current)return;
      const receipt=await request<{remaining:number}>(owner,'POST','export',{
        pair:data.pair,zone:Intl.DateTimeFormat().resolvedOptions().timeZone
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
  if(typeof state!=='object')return null;
  const left=remaining??state.remaining.exports;
  return <div className="cmp cmp-report">
    <div className="cmp-intro">
      <button className="cmp-back" disabled={busy} onClick={back}><ArrowLeft/>Comparison</button>
      <h1 tabIndex={-1}>Report preview</h1>
      <p>{data.title} · {data.range}</p>
    </div>
    <figure>
      <canvas ref={canvas} aria-label={'Practice report for '+data.range+'. '+data.change.join(' ')} role="img"/>
      <figcaption>1 / 1</figcaption>
    </figure>
    <div className="cmp-actions">
      <div><span><File/>PDF · 1 page</span><span><ShieldCheck/><span><span>Pitch data only. </span>No audio.</span></span></div>
      {error&&<p role="alert">{error}</p>}
      {url?<a className="pc-btn main" href={url} download={file}><Download/>Download again</a>:
        <button className="pc-btn main" disabled={busy||!logo} onClick={download}>
          <Download/>{busy?'Preparing PDF…':'Download PDF'}
        </button>}
      <p role="status">{left} of {state.limits.reports_per_month} exports left this month{left===0&&<><br/>Previously exported pairs are still available.</>}</p>
    </div>
  </div>;
}
