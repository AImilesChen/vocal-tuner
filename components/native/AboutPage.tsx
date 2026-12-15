import {Section, Plans, Faq} from '@/components/Layout';
import {SiteHeader,SiteFooter} from '@/components/site/SiteChrome';
import {Text} from './HomePage';
import {uiStringsFor} from '@/lib/ui-strings';
import type {NativeRouteProps} from './registry';
export function AboutPage({content,config,route}:NativeRouteProps){const t=uiStringsFor(config.language);return <><SiteHeader route={route} config={config}/><main id="main" className="reading about"><header className="ss-container pageHeading"><h1>{content.h1}</h1><div className="ss-flow"><p><Text value={content.heroText}/></p></div></header>{content.sections.map((s,i)=><Section title={s.title} id={s.id} key={s.id} band={i%2===0}><div className="ss-flow"><p><Text value={s.body}/></p></div>{i===0&&content.ctas?.map(a=><a className="ss-primary" key={a.href} href={a.href}>{a.label}</a>)}</Section>)}</main><SiteFooter route={route} config={config}/></>}
