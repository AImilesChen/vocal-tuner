'use client';
import AnalyticsTags,{CookieButton} from '../AnalyticsTags';
import {AccountArea, useAccount} from '../AccountArea';
import { Header, Footer } from '@/components/Layout';
import { usePathname } from 'next/navigation';
import type {Route,SiteConfig} from '@/lib/content';
import {uiStringsFor} from '@/lib/ui-strings';
type Props={config:SiteConfig;route?:Route;currentPath?:string};
function Brand({config}:{config:SiteConfig}){return <a className="ss-brand" href="/"><img src={config.brandLogo ?? undefined} width="34" height="34" alt=""/>{config.brandName}</a>}
export function SiteHeader({config,currentPath,route}:Props){
  const pathname=usePathname();
  const path=currentPath ?? pathname;
  const t=uiStringsFor(config.language);
  const auth=useAccount();
  const historyPage=path.startsWith('/history');
  const links=config.nav.map(link=><a key={link.href} href={link.href}
    aria-current={link.href.replace(/\/$/,'')===path?.replace(/\/$/,'')?'page':undefined}>{link.label}</a>);
  if(typeof auth.state==='object'){
    links.splice(links.length-1,0,<a key="history" href="/history/" aria-current={historyPage?'page':undefined}
      onClick={event=>{
        if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey&&document.querySelector('[data-keep-practice="true"]')){
          event.preventDefault();
          window.open('/history/','_blank','noopener');
        }
      }}>Practice History</a>);
  }
  links.push(<AccountArea key="account" auth={auth} path={path}/>);
  return <>
    <a className="skip" href="#main">{t.skip}</a>
    <Header brand={<Brand config={config}/>} links={links} menuLabel={t.menu}
      className={historyPage?'history-header':route?.path==='/pricing/'?'price-header':undefined}
      toolLink={historyPage||route?.path==='/pricing/'?<a href="/">Pitch Tuner</a>:null}/>
    {auth.notice && <div role="status" className="vt-notice">{auth.notice}
      <button type="button" aria-label="Dismiss" onClick={()=>auth.notify('')}>×</button>
    </div>}
  </>;
}
export function SiteFooter({config}:Props){
  const t=uiStringsFor(config.language);
  const info=<>
    {config.footerNote} <a href="/about/#ownership">mileschen</a> · <CookieButton/> ·{' '}
    {config.contactEmail && <a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a>}{' '}
    <a href="https://shipsite.ai">{t.credit}</a>
  </>;
  return <>
    <AnalyticsTags/>
    <Footer smallprint={info}>
      <div className="footer-grid"><Brand config={config}/>
        {config.footerGroups?.map(g=><div key={g.title}>
          <strong>{g.title}</strong>
          {g.links.map(l=><a key={l.href} href={l.href}>{l.label}</a>)}
        </div>)}
      </div>
    </Footer>
  </>;
}
