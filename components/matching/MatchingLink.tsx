'use client';
import {ArrowUpRight} from 'lucide-react';
import {transferKey} from './round';

export function MatchingLink({range,stop}:{range?:[number,number];stop?:()=>void}){
  return <a className={range?'range-compare':'home-jump'} href="/pitch-matching-test/" onClick={event=>{
    if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    if(range){
      stop?.();
      try{
        sessionStorage.setItem(transferKey,JSON.stringify({range,time:Date.now()}));
        event.currentTarget.href='/pitch-matching-test/#my-range';
      }catch{event.currentTarget.href='/pitch-matching-test/#manual-range'}
    }else{
      const monitor=document.querySelector('#tool');
      const target=monitor?.querySelector<HTMLSelectElement>('select[name=target]')?.value;
      const url='/pitch-matching-test/'+(target&&target!=='nearest'?'?target='+encodeURIComponent(target):'');
      if(monitor?.getAttribute('data-keep-practice')==='true'){
        event.preventDefault();
        window.open(url,'_blank','noopener');
      }else event.currentTarget.href=url;
    }
  }}>{range?'Practice in my range':'Take the pitch matching test'} <ArrowUpRight size={18}/></a>
}
