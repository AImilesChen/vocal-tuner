'use client';
import { Header, Footer } from '@/components/Layout';
import { usePathname } from 'next/navigation';
import type {Route,SiteConfig} from '@/lib/content';
import {uiStringsFor} from '@/lib/ui-strings';
type Props={config:SiteConfig;route?:Route;currentPath?:string};
function Brand({config}:{config:SiteConfig}){return <a className="ss-brand" href="/"><img src={config.brandLogo ?? undefined} width="34" height="34" alt=""/>{config.brandName}</a>}
export function SiteHeader({config,currentPath}:Props){const pathname=usePathname();const path=currentPath ?? pathname;const t=uiStringsFor(config.language);return <><a className="skip" href="#main">{t.skip}</a><Header brand={<Brand config={config}/>} links={config.nav.map(link=><a key={link.href} href={link.href} aria-current={link.href.replace(/\/$/,'')===path?.replace(/\/$/,'')?'page':undefined}>{link.label}</a>)} menuLabel={t.menu}/></>}
export function SiteFooter({config}:Props){const t=uiStringsFor(config.language);return <Footer smallprint={<>{config.footerNote} {config.contactEmail && <a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a>} <a href="https://shipsite.ai">{t.credit}</a></>}><div className="footer-grid"><Brand config={config}/>{config.footerGroups?.map(g=><div key={g.title}><strong>{g.title}</strong>{g.links.map(l=><a key={l.href} href={l.href}>{l.label}</a>)}</div>)}</div></Footer>}
