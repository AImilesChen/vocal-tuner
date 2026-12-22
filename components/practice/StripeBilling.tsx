'use client';
import {createContext,useContext,useEffect,useRef,useState} from 'react';
import {ArrowRight} from 'lucide-react';
import {signInPath,useAccount} from '../AccountArea';

type Tier='review'|'review-year';
type StripeStatus={mode:'test'|'live';checkoutEnabled:boolean};
const messages:Record<string,string>={
  sign_in_required:'Sign in with Google to continue.',
  checkout_in_progress:'A checkout is opening for this account. Wait a moment and try again.',
  checkout_closed:'Subscriptions are temporarily unavailable. Try again later.',
  subscription_exists:'A subscription is already associated with this account. Manage it in My account.',
  no_subscription:'No Stripe subscription is associated with this account yet.',
  checkout_unavailable:'This checkout session is no longer available. Try again later.'
};

function useStripeStatusRequest(){
  const [active,setActive]=useState<StripeStatus|null|undefined>(undefined);
  const [attempt,setAttempt]=useState(0);
  const [failed,setFailed]=useState(false);
  const retry=()=>{setFailed(false);setActive(undefined);setAttempt(n=>n+1);};
  useEffect(()=>{
    const controller=new AbortController();
    const timeout=setTimeout(()=>{
      controller.abort();
      setFailed(true);
    },8000);
    fetch('/api/pay/status',{cache:'no-store',signal:controller.signal}).then(response=>{
      if(!response.ok)throw Error('Payment status unavailable');
      return response.json();
    }).then(value=>{
      if(!controller.signal.aborted)setActive(value.keysBound===true&&(value.mode==='test'||value.mode==='live')
        ? {mode:value.mode,checkoutEnabled:value.checkoutEnabled===true} : null);
    }).catch(()=>{if(!controller.signal.aborted)setFailed(true)})
      .finally(()=>clearTimeout(timeout));
    return ()=>{clearTimeout(timeout);controller.abort();};
  },[attempt]);
  return {active,failed,retry};
}

export function useStripeStatus(){
  return useStripeStatusRequest().active;
}

async function billing(path:string,body:object={}){
  const res=await fetch('/api/pay/'+path,{
    method:'POST',cache:'no-store',signal:AbortSignal.timeout(25000),
    headers:{'Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify(body)
  });
  const result=await res.json();
  if(!res.ok)throw Error(messages[result.error]??'Stripe could not complete this request. Try again.');
  return result;
}

const PricingStatus=createContext<(ReturnType<typeof useStripeStatusRequest>&{selected:'monthly'|'yearly'|null})|null>(null);
export function PricingProvider({children}:{children:React.ReactNode}){
  const status=useStripeStatusRequest();
  const [selected,setSelected]=useState<'monthly'|'yearly'|null>(null);
  useEffect(()=>{
    const plan=new URLSearchParams(location.search).get('plan');
    if(plan==='monthly'||plan==='yearly')setSelected(plan);
  },[]);
  return <PricingStatus.Provider value={{...status,selected}}>{children}</PricingStatus.Provider>;
}

export function SubscribeButton({tier}:{tier:Tier}){
  const {active,failed,retry,selected}=useContext(PricingStatus)!;
  const {state,refresh}=useAccount();
  const [pending,setPending]=useState(false);
  const [failure,fail]=useState('');
  const cycle=tier==='review-year'?'yearly':'monthly';
  const loggedIn=typeof state==='object';
  const paid=loggedIn&&(state.plan==='review'||state.plan==='review-year');
  const resumeSelection=selected===cycle&&loggedIn&&!paid&&active?.checkoutEnabled===true;
  const selectedActions=useRef<HTMLDivElement>(null);
  const revealed=useRef(false);
  useEffect(()=>{
    if(!resumeSelection||revealed.current||!selectedActions.current)return;
    revealed.current=true;
    const actions=selectedActions.current;
    actions.closest('article')?.scrollIntoView({block:'nearest'});
    actions.querySelector('button')?.focus({preventScroll:true});
  },[resumeSelection]);
  if(failed||state==='retry')return <div className="price-actions">
    <button type="button" aria-label={'Retry '+cycle+' checkout'} onClick={()=>{retry();if(state==='retry')void refresh();}}>
      Retry checkout
    </button>
  </div>;
  if(active===undefined||state==='loading')return <div className="price-status" role="status">Checking checkout…</div>;
  if(!active?.checkoutEnabled||state==='off')return <p className="price-status">Checkout unavailable</p>;
  const test=active.mode==='test';
  async function subscribe(){
    if(pending)return;
    setPending(true);fail('');
    try{
      const result=await billing('checkout',{tier});
      location.assign(result.url);
    }catch(err){fail((err as Error).message);setPending(false)}
  }
  return <div className="price-actions" ref={selectedActions} data-plan-selected={resumeSelection?'true':undefined}>
    {resumeSelection&&<p className="price-plan-selected" role="status">{cycle==='yearly'?'Yearly':'Monthly'} plan selected</p>}
    {paid?<a href="/account/">Manage subscription<ArrowRight aria-hidden="true"/></a>:
      typeof state==='object'?<button type="button" disabled={pending} onClick={subscribe}>
        {pending?'Opening Stripe…':test?'Start test checkout':'Subscribe '+cycle}
        {!pending&&<ArrowRight aria-hidden="true"/>}
      </button>:<a href={signInPath('/pricing/?plan='+cycle)} aria-label={test?'Sign in to test checkout':'Sign in to subscribe '+cycle}>
        {test?'Sign in to test checkout':'Sign in to subscribe'}<ArrowRight aria-hidden="true"/>
      </a>}
    {failure&&<p role="alert">{failure}</p>}
  </div>;
}

function RenewalReminder({end,yearly}:{end:number;yearly:boolean}){
  const stamp=(ms:number)=>new Date(ms).toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
  const now=Date.now(),renew=end*1000;
  if(renew<=now+60000)return null;
  const event=Math.max(renew-3*86400000,now+30000);
  const ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Vocal Tuner//Renewal//EN','BEGIN:VEVENT',
    'UID:pro-'+end+'@vocaltuner.net','DTSTAMP:'+stamp(now),'DTSTART:'+stamp(event),
    'DTEND:'+stamp(Math.min(event+900000,renew)),'SUMMARY:Review Vocal Tuner Pro renewal',
    'DESCRIPTION:Review '+(yearly?'US$49.90 yearly':'US$7.99 monthly')+' renewal before '+stamp(renew),
    'URL:https://vocaltuner.net/account/','BEGIN:VALARM','ACTION:DISPLAY',
    'DESCRIPTION:Review Vocal Tuner renewal','TRIGGER:PT0S','END:VALARM','END:VEVENT','END:VCALENDAR',''].join('\\r\\n');
  return <p><a download="vocal-tuner-renewal.ics" href={'data:text/calendar;charset=utf-8,'+encodeURIComponent(ics)}>Add a renewal reminder to your calendar</a></p>;
}

export function StripeAccountBilling(){
  const active=useStripeStatus();
  const {state,refresh}=useAccount();
  const [pending,setPending]=useState(false);
  const [feedback,report]=useState('');
  const [returned,setReturned]=useState(false);
  const [linked,setLinked]=useState('');
  const id=typeof state==='object'?state.user.id:'';
  const paid=typeof state==='object'&&(state.plan==='review'||state.plan==='review-year');
  useEffect(()=>{
    if(active&&new URLSearchParams(location.search).get('checkout')==='returned')setReturned(true);
  },[active]);
  useEffect(()=>{
    if(!active||!id)return;
    const controller=new AbortController();
    fetch('/api/pay/customer',{cache:'no-store',signal:controller.signal}).then(r=>r.json()).then(body=>{
      if(!controller.signal.aborted&&body.hasCustomer)setLinked(id);
    }).catch(()=>{});
    return ()=>controller.abort();
  },[active,id]);
  useEffect(()=>{
    if(!active||!id||!returned||paid)return;
    let checks=0;
    const timer=setInterval(()=>{
      void refresh();
      if(++checks===8)clearInterval(timer);
    },2500);
    return ()=>clearInterval(timer);
  },[active,id,paid,refresh,returned]);
  if(!active||typeof state!=='object'||(!returned&&!paid&&linked!==id))return null;
  const profile=state;
  async function action(path:'refresh'|'portal'){
    if(pending)return;
    setPending(true);report('');
    try{
      const result=await billing(path);
      if(path==='portal'){location.assign(result.url);return}
      await refresh();report('Subscription status refreshed.');
    }catch(err){report((err as Error).message)}
    finally{setPending(false)}
  }
  return <section className="pc-sandbox">
    <h2>{active.mode==='test'?'Stripe sandbox':'Subscription'}</h2>
    {paid&&<p>{profile.plan==='review-year'?'Pro Yearly':'Pro Monthly'}{profile.paid_until&&<>
      {' · '+(profile.cancel_at_period_end?'Access ends ':'Paid through ')}
      {new Date(profile.paid_until*1000).toLocaleDateString('en-US',{timeZone:'UTC'})} UTC
    </>}</p>}
    {paid&&!profile.cancel_at_period_end&&<p>Renews automatically at {profile.plan==='review-year'?'US$49.90 per year':'US$7.99 per month'}, tax included. Choose Manage billing to cancel before renewal.</p>}
    {paid&&profile.paid_until&&!profile.cancel_at_period_end&&<RenewalReminder end={profile.paid_until} yearly={profile.plan==='review-year'}/>}
    {paid&&profile.cancel_at_period_end&&<p>Renewal is off. You keep access through the date above.</p>}
    {paid&&<p><a href="/contact/?topic=withdrawal">Withdraw from contract here</a></p>}
    {!paid&&returned&&<p>Waiting for Stripe to confirm your subscription. Your Pro access will appear here after payment is confirmed.</p>}
    <div className="pc-row">
      <button type="button" className="pc-btn" disabled={pending} onClick={()=>void action('refresh')}>Refresh subscription</button>
      <button type="button" className="pc-btn" disabled={pending} onClick={()=>void action('portal')}>Manage billing</button>
    </div>
    {feedback&&<p role="status">{feedback}</p>}
  </section>;
}
