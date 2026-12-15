import {Section, Plans, Faq} from '@/components/Layout';
import {SiteHeader,SiteFooter} from '@/components/site/SiteChrome';
import {Text} from './HomePage';
import {uiStringsFor} from '@/lib/ui-strings';
import type {NativeRouteProps} from './registry';
export function PrivacyPage({content,config,route}:NativeRouteProps){const t=uiStringsFor(config.language);return <><SiteHeader route={route} config={config}/><main id="main" className="reading privacy"><header className="ss-container pageHeading"><h1>{content.h1}</h1><div className="ss-flow"><p><Text value={content.heroText}/></p></div></header><div className="ss-container policyColumns"><nav aria-label={t.policyNav}><strong>{t.policyNav}</strong>{content.sections.map(s=><a key={s.id} href={"#"+s.id}>{s.title}</a>)}</nav><div>{content.sections.map(s=><section key={s.id} id={s.id}><h2>{s.title}</h2><div className="ss-flow"><p><Text value={s.body}/></p></div></section>)}<a className="bodyLink" href="/">{t.practiceLink}</a></div></div></main><SiteFooter route={route} config={config}/></>}
