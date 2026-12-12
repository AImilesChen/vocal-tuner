import {Section, Plans, Faq} from '@/components/Layout';
import {SiteHeader,SiteFooter} from '@/components/site/SiteChrome';
import {Text} from './HomePage';
import {uiStringsFor} from '@/lib/ui-strings';
import type {NativeRouteProps} from './registry';
export function CookiesPage({content,config,route}:NativeRouteProps){const t=uiStringsFor(config.language);return <><SiteHeader route={route} config={config}/><main id="main" className="reading cookies"><header className="ss-container pageHeading"><h1>{content.h1}</h1><p><Text value={content.heroText}/></p></header><div className="ss-container cookieNotes">{content.sections.map(s=><section key={s.id} id={s.id}><h2>{s.title}</h2><p><Text value={s.body}/></p></section>)}<a className="bodyLink" href="/">{t.practiceLink}</a></div></main><SiteFooter route={route} config={config}/></>}
