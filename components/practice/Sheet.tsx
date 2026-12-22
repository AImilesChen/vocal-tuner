'use client';
import {useEffect,useRef,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {ArrowLeft,ChartNoAxesColumnIncreasing,FileText,History,X} from 'lucide-react';
import {useStripeStatus} from './StripeBilling';
import {useAccount,practiceLogin,signInPath} from '../AccountArea';

export function Sheet({title,close,children,busy=false}:{title:string;close:()=>void;children:ReactNode;busy?:boolean}){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const d=dialog.current!;
    d.showModal();
    d.querySelector('input')?.focus();
    return ()=>d.close();
  },[]);
  return createPortal(<dialog ref={dialog} className="pc-sheet" aria-label={title}
    onCancel={e=>{e.preventDefault();if(!busy)close()}}
    onClick={e=>{if(!busy&&e.target===dialog.current)close()}}>
    <div className="pc-window">
      <button className="pc-close" type="button" disabled={busy} aria-label="Close" onClick={close}><X/></button>
      {children}
    </div>
  </dialog>,document.body);
}

export function Access({close,keep=false,page}:{page?:string;close?:()=>void;keep?:boolean}){
  const auth=useAccount(), free=typeof auth.state==='object';
  const Heading=page?'h1':'h2';
  const paidPlans=useStripeStatus()?.checkoutEnabled;
  return <div className="pc-access">
    <img src="/practice/notice.webp" alt=""/>
    <div className="pc-body">
      <Heading>{page||(free?'Save with Pro':'Sign in to continue')}{free&&!paidPlans&&<span>Checkout unavailable</span>}</Heading>
      {free?<><ul>
        <li><History/>Save practice history</li>
        <li><ChartNoAxesColumnIncreasing/>Compare across days</li>
        <li><FileText/>Download reports</li>
      </ul>{paidPlans&&<a className="pc-btn" href="/pricing/" target={keep?'_blank':undefined} rel="noopener">View Pro plans</a>}</>:<>
        <p>{keep?'Use Google in a new tab and return here. Saving requires Pro access.':page==='Practice history'?'Sign in with Google to open your saved Pro practice sessions.':'Sign in with Google to view your account.'}</p>
        {auth.state==='retry'?<button className="pc-btn" onClick={()=>void auth.refresh()}>Retry</button>:
          auth.state==='off'?<p>Sign-in is currently unavailable.</p>:
          <a className="pc-btn main" href={keep?practiceLogin:signInPath(location.pathname)}
            target={keep?'_blank':undefined} rel="noopener">Sign in with Google</a>}
      </>}
      {close?<button type="button" className={'pc-btn '+(free?'main':'')} onClick={close}><ArrowLeft/>Back to practice</button>:
        <a className={'pc-btn '+(free?'main':'')} href="/"><ArrowLeft/>Back to practice</a>}
    </div>
  </div>
}
