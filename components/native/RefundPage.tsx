import {Section, Plans, Faq} from '@/components/Layout';
import {SiteHeader,SiteFooter} from '@/components/site/SiteChrome';
import {Text} from './HomePage';
import {uiStringsFor} from '@/lib/ui-strings';
import type {NativeRouteProps} from './registry';
export function RefundPage({content,config,route}:NativeRouteProps){const t=uiStringsFor(config.language);return <><SiteHeader route={route} config={config}/><main id="main" className="reading refund"><header className="ss-lines pageHeading"><div className="ss-container"><h1>{content.h1}</h1><p><Text value={content.heroText}/></p></div></header>{content.sections.map((s,i)=><Section key={s.id} title={s.title} id={s.id} band={i===0}><p className={i===0 ? "readingMeasure" : undefined}><Text value={s.body}/></p>{i===0?<a className="bodyLink" href="/contact/">{t.helpContact}</a>:<a className="bodyLink" href="/">{t.practiceLink}</a>}</Section>)}</main><SiteFooter route={route} config={config}/></>}
