'use client';
import {useEffect, useRef, useState, type FormEvent} from 'react';
import type {NativeRouteProps} from './registry';
import {SiteHeader,SiteFooter} from '@/components/site/SiteChrome';
import {Text} from './HomePage';

type ReceiptMail='sent'|'pending'|'unavailable';
const topics = {
  practice:'Practice and technical help', billing:'Billing and subscriptions',
  privacy:'Privacy and data access', delete:'Request account or data deletion',
  withdrawal:'Withdraw from contract here'
};

export function ContactPage({config,route,content}:NativeRouteProps){
  const [topic,change] = useState('practice');
  const [busy,setBusy] = useState(false);
  const [error,fail] = useState('');
  const [review,show] = useState(false);
  const [receipt,save] = useState('');
  const [receiptMail,setReceiptMail] = useState<ReceiptMail>('unavailable');
  const [mailNotice,setMailNotice] = useState('');
  const [retrying,setRetrying] = useState(false);
  const request = useRef({id:'',payload:''});
  const withdraw = topic==='withdrawal';
  useEffect(()=>{
    const param=new URLSearchParams(location.search).get('topic');
    if(param&&Object.hasOwn(topics,param))change(param);
  },[]);
  async function send(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(busy)return;
    fail('');
    const form=new FormData(e.currentTarget);
    const email=String(form.get('email')).trim();
    const name=String(form.get('name')||'').trim();
    const details=String(form.get('message')||'').trim();
    if(!details||(withdraw&&!name)){fail('Please complete all required fields.');return}
    if(withdraw&&!review){show(true);return}
    const message=withdraw?'I withdraw from my Vocal Tuner Pro contract. Contract details: '+details:details;
    const payload=JSON.stringify({email,name,topic,message});
    if(request.current.payload!==payload)request.current={id:crypto.randomUUID(),payload};
    setBusy(true);
    try{
      const response=await fetch('/api/_site/contact',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({email,name,topic,message,request_id:request.current.id})});
      const result=await response.json();
      if(response.ok&&result.ok&&result.id&&result.received){
        setReceiptMail(result.acknowledgement==='sent'||result.acknowledgement==='pending'
          ?result.acknowledgement:'unavailable');
        save(['Vocal Tuner · '+topics[topic as keyof typeof topics],result.id,result.received,
          name,email,message,'support@vocaltuner.net'].filter(Boolean).join('\n'));
      } else if(response.status===429)fail('Too many requests. Please email support or try again later.');
      else throw Error();
    }catch{fail('We could not confirm receipt. Please retry or email support@vocaltuner.net.')}
    finally{setBusy(false)}
  }
  async function retryReceiptEmail(){
    if(retrying||!request.current.id)return;
    setRetrying(true);
    setMailNotice('');
    try{
      const response=await fetch('/api/_site/contact',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...JSON.parse(request.current.payload),request_id:request.current.id,retry_acknowledgement:true})});
      if(!response.ok)throw Error('Receipt status unavailable');
      const result=await response.json();
      const status=result.acknowledgement;
      setReceiptMail(status==='sent'||status==='pending'?status:'unavailable');
      if(status==='pending'&&result.retryAfter>0){
        const minutes=Math.ceil(result.retryAfter/60);
        setMailNotice('You can check again in about '+minutes+' '+(minutes===1?'minute.':'minutes.'));
      }
    }catch{setMailNotice('Could not check the email status. Try again or use the downloaded receipt.');}
    finally{setRetrying(false);}
  }

  return <>
    <SiteHeader config={config} route={route}/>
    <main id="main" className="vt-info">
      <header><h1>{content.h1}</h1><p>{content.heroText}</p></header>
      <div className="vt-columns vt-support">
        {receipt?<section role="status">
          <h2>{withdraw?'Withdrawal received':'Request received'}</h2>
          <p>{withdraw&&receiptMail==='sent'?'We sent an acknowledgement to your confirmation email.':
            withdraw&&receiptMail==='pending'?'Your request was saved. The acknowledgement email is pending.':
            withdraw?'Your request was saved. Email acknowledgement is unavailable.':
            'Download and keep this receipt for your records.'} We will review the request and follow up by email.</p>
          <pre>{receipt}</pre>
          <div className="vt-receipt-actions">
            <a className="vt-solid" download="vocal-tuner-receipt.txt" href={'data:text/plain;charset=utf-8,'+encodeURIComponent(receipt)}>Download receipt</a>
            {withdraw&&receiptMail==='pending'&&<button type="button" className="vt-choices" onClick={retryReceiptEmail} disabled={retrying}>
              {retrying?'Checking email…':'Retry receipt email'}
            </button>}
          </div>
          {mailNotice&&<p role="status">{mailNotice}</p>}
          {withdraw&&receiptMail==='unavailable'&&<p>For an emailed copy, <a href="mailto:support@vocaltuner.net">contact support</a> with your reference number.</p>}
        </section>:<form data-shipsite-contact onSubmit={send}>
          <label>Topic<select value={topic} disabled={busy||review} onChange={e=>{change(e.target.value);fail('')}}>
            {Object.entries(topics).map(([k,label])=><option key={k} value={k}>{label}</option>)}
          </select></label>
          {withdraw&&<label>Full name<input name="name" autoComplete="name" maxLength={120} required readOnly={review||busy}/></label>}
          <label>{withdraw?'Confirmation email':'Reply email'}<input name="email" type="email" autoComplete="email" maxLength={254} required readOnly={review||busy}/></label>
          {topic==='delete'&&<p>Specify the account or saved data you want removed. We verify ownership first. To stop renewal, use Manage billing separately.</p>}
          {withdraw&&<p>Identify your plan and purchase date or provide a receipt reference. No reason is required.</p>}
          <label>{withdraw?'Contract details':'Message'}<textarea name="message" maxLength={withdraw?1000:4000} rows={4} required readOnly={review||busy}/></label>
          {review&&<strong>I withdraw from my Vocal Tuner Pro contract identified above.</strong>}
          <small>We use these details to handle your request. <a href="/privacy/#support">Privacy policy</a></small>
          <div><button className="vt-solid" disabled={busy}>{busy?'Sending…':review?'Confirm withdrawal':withdraw?'Review withdrawal':'Send request'}</button>
            {review&&<button className="vt-choices" type="button" disabled={busy} onClick={()=>show(false)}>Edit details</button>}</div>
          {error&&<p role="alert">{error}</p>}
        </form>}
        <aside>{content.sections.map(s=><section key={s.id} id={s.id}><h2>{s.title}</h2><p><Text value={s.body}/></p></section>)}</aside>
      </div>
    </main>
    <SiteFooter config={config} route={route}/>
  </>;
}
