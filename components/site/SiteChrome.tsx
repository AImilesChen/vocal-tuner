'use client';
import AnalyticsTags,{CookieButton} from '../AnalyticsTags';
import {AccountArea, useAccount} from '../AccountArea';
import { Header, Footer } from '@/components/Layout';
import {Mail,Mic,ArrowRight,AudioLines,Headphones,History,Tag,Check,ChevronRight} from 'lucide-react';
import { usePathname } from 'next/navigation';
import type {Route,SiteConfig} from '@/lib/content';
import {uiStringsFor} from '@/lib/ui-strings';
type Props={config:SiteConfig;route?:Route;currentPath?:string};
function Brand({config}:{config:SiteConfig}){return <a className="ss-brand" href="/"><img src={config.brandLogo ?? undefined} width="34" height="34" alt=""/>{config.brandName}</a>}
const historyHref=(signedIn:boolean)=>signedIn?'/history/':'/singing-practice-tracker/';

function keepPractice(event:React.MouseEvent<HTMLAnchorElement>){
  if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  if(document.querySelector('[data-keep-practice="true"]')){
    event.preventDefault();
    window.open(event.currentTarget.href,'_blank','noopener');
  }
}

export function PracticeShortcuts(){
  const {state}=useAccount();
  return <nav aria-label="More practice tools" className="vt-more-tools">
    <a href="/vocal-range-test/" onClick={keepPractice}><AudioLines/><span>Vocal Range <span>Test</span></span><ArrowRight/></a>
    <a href="/pitch-matching-test/" onClick={keepPractice}><Headphones/><span>Pitch Matching <span>Test</span></span><ArrowRight/></a>
    <a href={historyHref(typeof state==='object')} onClick={keepPractice}><History/><span>Practice <span>history</span></span><ArrowRight/></a>
  </nav>;
}

export function SiteHeader({config,currentPath,route}:Props){
  const pathname=usePathname();
  const path=currentPath ?? pathname ?? route?.path ?? '/';
  const t=uiStringsFor(config.language);
  const auth=useAccount();
  const historyPage=path.startsWith('/history')||path==='/singing-practice-tracker/';
  const entry=(link:{href:string;label:string})=>{
    const history=link.href==='/singing-practice-tracker/';
    const href=history?historyHref(typeof auth.state==='object'):link.href;
    const Icon=history?History:href==='/'?Mic:href==='/pricing/'?Tag:href==='/vocal-range-test/'?AudioLines:Headphones;
    const current=history?historyPage:href.replace(/\/$/,'')===path.replace(/\/$/,'');
    return <a key={href} href={href} aria-current={current?'page':undefined}
      onClick={keepPractice}>
      <Icon aria-hidden="true"/>{link.label}{current?<Check aria-hidden="true"/>:<ChevronRight aria-hidden="true"/>}
    </a>;
  };
  const links=config.nav.filter(l=>l.href!=='/').map(entry);
  links.push(<AccountArea key="account" auth={auth} path={path}/>);
  return <>
    <a className="skip" href="#main">{t.skip}</a>
    <Header brand={<Brand config={config}/>} links={links} menuLabel={t.menu}
      className="vt-header" toolLink={entry({href:'/',label:'Vocal Tuner'})}/>
    {auth.notice && <div role="status" className="vt-notice">{auth.notice}
      <button type="button" aria-label="Dismiss" onClick={()=>auth.notify('')}>×</button>
    </div>}
  </>;
}
export function SiteFooter({config}:Props){
  const t=uiStringsFor(config.language);
  const info=<>
    <span>© {new Date().getUTCFullYear()} {config.brandName} · Operated by <a href="/about/#ownership">mileschen</a></span>
    <a href="https://shipsite.ai">{t.credit}</a>
  </>;
  return <Footer className="vt-footer" smallprint={info}>
    <nav aria-label="Footer" className="vt-footer-nav">
      <div className="vt-identity">
        <Brand config={config}/>
        <p>{config.footerNote}</p>
        {config.contactEmail && <a className="vt-email" href={`mailto:${config.contactEmail}`}>
          <Mail size={16} aria-hidden="true"/>{config.contactEmail}
        </a>}
      </div>
      {config.footerGroups?.map(group=>{
        const policies=group.links.some(link=>link.href==='/cookies/');
        return <div className="vt-link-group" key={group.title}>
          <strong>{group.title==='Practice'
            ? <><span className="vt-wide-label">{group.title}</span><span className="vt-small-label">Explore</span></>
            : group.title}</strong>
          {group.links.map(link=><a key={link.href} href={link.href}>{link.label}</a>)}
          {policies && <CookieButton withIcon/>}
        </div>;
      })}
    </nav>
    <div className="vt-footer-privacy"><AnalyticsTags/></div>
  </Footer>;
}
