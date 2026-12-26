"use client";

import {useEffect, useRef, useState} from "react";
import {SlidersHorizontal} from "lucide-react";
import {allowMeasurement, automated, privacySignal} from "@/lib/shipsite-events";
import {analyticsLanding} from "@/lib/vocal-analytics";
import config from "@/lib/site-config.json";

const key = 'vt-privacy-1';
const lifetime = 180 * 86400000;
const off = {counts:false, google:false};
type Choice = typeof off;
const id = config.analyticsTags.ga4;
let installed = false;
function read(): Choice | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    if (typeof value?.counts === 'boolean' && typeof value.google === 'boolean' &&
        Number.isFinite(value.until) && Date.now() < value.until && value.until <= Date.now()+lifetime)
      return {counts:value.counts, google:value.google};
    if (value) localStorage.removeItem(key);
  } catch { /* Optional storage can be unavailable. */ }
}

function clearCookies(google: boolean) {
  try {
    for (const pair of document.cookie.split(';')) {
      const name = pair.trim().split('=')[0];
      if (!/^(_clck|_clsk)$/.test(name) && !(google && /^_ga(_[\w-]+)?$/.test(name))) continue;
      for (const domain of ['', '; Domain='+location.hostname])
        document.cookie = name+'=; Max-Age=0; Path=/; SameSite=Lax'+domain;
    }
  } catch { /* Cookies blocked */ }
}

function apply(choice: Choice) {
  const blocked = privacySignal();
  const publicPage = /^\/(?:pricing\/?|pitch-matching-test\/?|singing-practice-tracker\/?|vocal-range-test\/?|about\/?)?$/.test(location.pathname)
    && !blocked;
  const google = publicPage && choice.google && !automated() && process.env.NEXT_PUBLIC_BUILD_ENV === 'production';
  const w = window as Window & {dataLayer?:unknown[], gtag?:(...args:unknown[])=>void,
    vocalAnalytics?:(name:string, props:object)=>void};
  Reflect.set(w,'ga-disable-'+id,!google);
  w.vocalAnalytics = google ? (name, props) => w.gtag?.('event', name, props) : undefined;
  clearCookies(!choice.google || blocked);
  if (google && !installed) {
    installed = true;
    const layer = (w.dataLayer = w.dataLayer || []);
    w.gtag = function () { layer.push(arguments); };
    w.gtag('consent','default',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
    w.gtag('js', new Date());
    w.gtag('config',id,{cookie_expires:lifetime/1000, cookie_update:false,
      allow_google_signals:false, allow_ad_personalization_signals:false,
      ...analyticsLanding(location.href, document.referrer)});
    const tag = document.createElement('script');
    tag.src = 'https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(id);
    tag.async = true;
    document.head.append(tag);
  }
  allowMeasurement(publicPage && choice.counts);
}

export function CookieButton({withIcon=false}:{withIcon?:boolean}) {
  return <button type="button" className="vt-choices" aria-haspopup="dialog" onClick={()=>window.dispatchEvent(new Event('vt-choices'))}>
    {withIcon && <SlidersHorizontal size={15} aria-hidden="true"/>}Cookie settings
  </button>;
}

export default function AnalyticsTags() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft,setDraft] = useState(off);
  const [locked,lock] = useState(false);
  const [notice,notify] = useState('');
  const [ask,prompt] = useState(false);
  useEffect(()=>{
    if(notice!=='Cookie choices saved.') return;
    const timer=window.setTimeout(()=>notify(''),3000);
    return ()=>window.clearTimeout(timer);
  },[notice]);
  useEffect(()=>{
    function sync() {
      const signal = privacySignal(), saved = read();
      const current = signal ? off : saved || off;
      setDraft(current);
      lock(signal);
      prompt(!signal && !saved);
      apply(current);
    }
    function open(){sync(); dialog.current?.showModal()}
    function changed(e:StorageEvent){if(!e.key || e.key===key)sync()}
    sync();
    window.addEventListener('storage',changed);
    window.addEventListener('pageshow',sync);
    window.addEventListener('vt-choices',open);
    return ()=>{
      window.removeEventListener('storage',changed);
      window.removeEventListener('pageshow',sync);
      window.removeEventListener('vt-choices',open);
    };
  },[]);
  function save(value:Choice) {
    const choice = privacySignal() ? off : value;
    try {
      localStorage.setItem(key,JSON.stringify({...choice,until:Date.now()+lifetime}));
      notify('Cookie choices saved.');
    } catch { notify('Your browser blocked storage. Choices apply on this page only.'); }
    apply(choice);
    prompt(false);
    dialog.current?.close();
  }
  return <>
    {ask && <aside className="vt-consent" aria-label="Optional cookies">
      <p>Allow usage counts and Google Analytics cookies? <a href="/cookies/">Learn more</a></p>
      <div><button type="button" onClick={()=>save(off)}>Reject all</button><button type="button" onClick={()=>save({counts:true,google:true})}>Accept all</button></div>
    </aside>}
    <div className="vt-saved" role="status">{notice}</div>
    <dialog ref={dialog} className="vt-dialog" aria-labelledby="vt-cookie-title">
      <h2 id="vt-cookie-title">Cookie settings</h2>
      <p>Essential storage keeps you signed in and remembers these choices for 180 days. You can practice with both options off.</p>
      {locked && <p>Your browser’s privacy signal keeps optional analytics off.</p>}
      <label><input type="checkbox" disabled={locked} checked={draft.counts} onChange={e=>setDraft({...draft,counts:e.target.checked})}/>Site usage counts</label>
      <p>Count page views and tool actions without a visitor ID.</p>
      <label><input type="checkbox" disabled={locked} checked={draft.google} onChange={e=>setDraft({...draft,google:e.target.checked})}/>Google Analytics</label>
      <p>Allow Google to measure visits using cookies. <a href="/cookies/">Cookie policy</a></p>
      <div><button onClick={()=>save(off)}>Reject all</button><button onClick={()=>save(draft)}>Save choices</button>
      <button onClick={()=>dialog.current?.close()}>Close</button></div>
    </dialog>
  </>;
}
