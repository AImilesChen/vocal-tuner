'use client';
import {createContext,useContext,useCallback,useEffect,useRef,useState} from 'react';
import {ChevronDown, LogOut, UserRound} from 'lucide-react';

export type Profile = {
  user:{id:string;email:string};
  limits:{saved_comparisons_per_month:number;stored_traces:number;reports_per_month:number};
  reset_at:number|null;
  plan:string;
  beta_until?:number;
  paid_until?:number;
  cancel_at_period_end?:boolean;
  remaining:{saves:number;exports:number;trace_slots:number};
};
type State = Profile | 'loading' | 'retry' | 'guest' | 'off';
const endpoint='/api/auth/';
export const signInPath=(next:string)=>endpoint+'google/start?next='+encodeURIComponent(next);
export const practiceLogin=signInPath('/?sign_in=complete');
const errors:Record<string,string>={
  cancelled:'Google sign-in canceled.',
  invalid_state:'Sign-in expired. Please try again.',
  rate_limited:'Too many sign-in attempts. Please wait a minute.',
  exchange_failed:'Could not verify your Google account. Try again.',
};

const Session=createContext<ReturnType<typeof useSession>|null>(null);
export function AccountProvider({children}:{children:React.ReactNode}){
  return <Session.Provider value={useSession()}>{children}</Session.Provider>;
}
export function useAccount(){return useContext(Session)!}
function useSession(){
  const [state,set]=useState<State>('loading');
  const [notice,notify]=useState('');
  const [busy,setBusy]=useState(false);
  const sequence=useRef(0);
  const refresh=useCallback(async()=>{
    const id=++sequence.current;
    try{
      const response=await fetch(endpoint+'me',{cache:'no-store',signal:AbortSignal.timeout(12000)});
      if(!response.ok)throw Error();
      const data=await response.json();
      if(sequence.current!==id)return;
      set(data.user?.email?data:data.sign_in_ready?'guest':'off');
      return Boolean(data.user);
    }catch{
      if(sequence.current===id)set('retry');
    }
  },[]);
  useEffect(()=>{
    const url=new URL(location.href);
    const result=url.searchParams.get('sign_in');
    if(result){
      url.searchParams.delete('sign_in');
      history.replaceState(history.state,'',url);
      if(result!=='complete')notify(Object.hasOwn(errors,result)?errors[result]:'Sign-in unavailable. Please try again.');
    }
    const channel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('vt-session'):null;
    const sync=()=>{if(!document.hidden)void refresh().then(ok=>{if(ok)notify(n=>n.startsWith("Finish signing")?"":n)})};
    if(channel)channel.onmessage=sync;
    void refresh().then(ok=>{
      if(ok&&result==='complete'){
        channel?.postMessage('refresh');
        notify('Signed in. Return to your practice tab.');
        if(history.length===1)window.close();
      }
    });
    const restore=(event:PageTransitionEvent)=>{if(event.persisted)sync()};
    const dismiss=(event:Event)=>{
      const drawer=document.querySelector<HTMLDetailsElement>('.ss-header-menu[open]');
      if(!drawer)return;
      const escape=event instanceof KeyboardEvent&&event.key==='Escape';
      if(escape||event.target instanceof Node&&!drawer.contains(event.target)&&event.type==='pointerdown'){
        drawer.open=false;
        if(escape)drawer.querySelector('summary')?.focus();
      }
    };
    window.addEventListener('pageshow',restore);
    window.addEventListener('focus',sync);
    document.addEventListener('visibilitychange',sync);
    document.addEventListener('pointerdown',dismiss);
    document.addEventListener('keydown',dismiss);
    return ()=>{
      sequence.current++;
      channel?.close();
      window.removeEventListener('pageshow',restore);
      window.removeEventListener('focus',sync);
      document.removeEventListener('visibilitychange',sync);
      document.removeEventListener('pointerdown',dismiss);
      document.removeEventListener('keydown',dismiss);
    };
  },[refresh]);
  const until=typeof state==='object'?state.beta_until:null;
  useEffect(()=>{
    if(!until)return;
    const timer=setTimeout(()=>void refresh(),Math.max(1000,Math.min(86400000,until*1000-Date.now()+500)));
    return ()=>clearTimeout(timer);
  },[until,refresh,state]);
  async function logout(){
    setBusy(true);
    try{
      const res=await fetch(endpoint+'logout',{method:'POST',headers:{'X-Requested-With':'fetch'},signal:AbortSignal.timeout(12000)});
      if(!res.ok)throw Error();
      ++sequence.current;
      set('guest');notify('Signed out.');
      if(typeof BroadcastChannel!=='undefined'){
        const c=new BroadcastChannel('vt-session');c.postMessage('refresh');c.close();
      }
    }catch{notify('Could not sign out. Please try again.')}
    finally{setBusy(false)}
  }
  return {state,notice,notify,busy,logout,refresh};
}

function GoogleMark(){
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
    <path fill="#4285F4" d="M17.64 9.205c0-.639-.057-1.252-.164-1.841H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.258h2.909c1.702-1.567 2.683-3.875 2.683-6.614z"/>
    <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.957-2.181l-2.909-2.258c-.805.54-1.835.859-3.048.859-2.344 0-4.329-1.584-5.037-3.711H.956v2.332A9 9 0 0 0 9 18z"/>
    <path fill="#FBBC05" d="M3.963 10.709a5.41 5.41 0 0 1 0-3.418V4.959H.956a9.01 9.01 0 0 0 0 8.082z"/>
    <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.441 1.346l2.581-2.581C13.463.892 11.425 0 9 0A9 9 0 0 0 .956 4.959l3.007 2.332C4.671 5.164 6.656 3.58 9 3.58z"/>
  </svg>;
}

export function AccountArea({auth,path}:{auth:ReturnType<typeof useAccount>;path:string}){
  const {state,busy,logout,notify,refresh}=auth;
  const ref=useRef<HTMLDivElement>(null);
  const [open,toggle]=useState(false);
  useEffect(()=>{
    if(!open)return;
    const away=(event:Event)=>{
      if(event instanceof KeyboardEvent){
        if(event.key!=='Escape')return;
        ref.current?.querySelector('button')?.focus();
      }else if(ref.current?.contains(event.target as Node))return;
      toggle(false);
    };
    document.addEventListener('pointerdown',away);
    document.addEventListener('focusin',away);
    document.addEventListener('keydown',away);
    return ()=>{
      document.removeEventListener('pointerdown',away);
      document.removeEventListener('focusin',away);
      document.removeEventListener('keydown',away);
    };
  },[open]);
  if(state==='off')return null;
  if(state==='loading')return <span aria-hidden="true" className="vt-account pending"/>;
  if(state==='retry')return <div className="vt-account"><button type="button" onClick={()=>void refresh()}>Retry account</button></div>;
  if(state==='guest'){
    const next=path==='/singing-practice-tracker/'?'/history/':location.pathname.endsWith('/')?location.pathname:path+'/';
    return <div className="vt-account">
      <a className="vt-google" data-shipsite-google-login href={endpoint+'google/start?next='+encodeURIComponent(next)}
        onClick={e=>{
          notify('');
          if(document.querySelector('[data-keep-practice="true"]')){
            e.preventDefault();
            window.open(practiceLogin,'_blank','noopener');
            notify('Finish signing in on the new tab. Your practice stays here.');
          }
        }}><span className="vt-login-short"><UserRound size={17}/>Sign in</span><span className="vt-login-full"><GoogleMark/>Sign in with Google</span></a>
    </div>;
  }
  const beta=state.plan==='pro-beta';
  const label=beta?'Pro Beta':state.plan==='free'?'Free':'Pro';
  return <div ref={ref} className="vt-account" data-open={open}>
    <button type="button" className="vt-account-toggle" aria-expanded={open}
      onClick={()=>{toggle(!open);if(!open)void refresh()}}>
      <UserRound size={18}/>Account<ChevronDown size={16}/>
    </button>
    <div className="vt-profile">
      <span className="vt-plan">{label}</span>
      <strong>{state.user.email}</strong>
      {beta && state.beta_until && <>
        <span>Access through {new Date(state.beta_until*1000).toLocaleDateString('en',{dateStyle:'medium'})}</span>
        <span>{state.remaining.saves} saves left this month</span>
      </>}
      <a className="vt-my-account" href="/account/">My account</a>
      <button type="button" disabled={busy} onClick={()=>{toggle(false);void logout()}}>
        <LogOut size={17}/>{busy?'Signing out…':'Sign out'}
      </button>
    </div>
  </div>;
}
