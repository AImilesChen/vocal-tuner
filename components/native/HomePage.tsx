import {HeroTool, Section, Faq, Points} from '@/components/Layout';
import {SiteHeader, SiteFooter} from '@/components/site/SiteChrome';
import {Monitor} from '@/components/tuner/Monitor';
import type {NativeRouteProps} from './registry';
import {uiStringsFor} from '@/lib/ui-strings';
import {Fragment} from 'react';
import {PitchIllustration} from './PitchIllustration';
export function Text({value}:{value:string}){return <>{value.split(/(\[[^\]]+\]\([^)]+\))/).map((s,i)=>{const m=s.match(/^\[([^\]]+)\]\(([^)]+)\)$/);return m?<a key={i} href={m[2]}>{m[1]}</a>:s})}</>}
export function HomePage({route,content,config}:NativeRouteProps){const t=uiStringsFor(config.language);return <><SiteHeader route={route} config={config}/><main id="main" className="vocal-home"><HeroTool title={content.h1} intro={<Text value={content.heroText}/>}>{content.toolHint && <p className="vt-hint"><Text value={content.toolHint}/></p>}<Monitor t={t}/></HeroTool>{content.sections.map((s,i)=><Fragment key={s.id}>{i===content.sections.length-1&&content.faq?.length?<Section title={t.faq}><Faq items={content.faq.map(f=>({question:f.question,answer:<Text value={f.answer}/>}))}/></Section>:null}<Section id={s.id} title={s.title} band={i%2===1} >{s.body && <p><Text value={s.body}/></p>}<PitchIllustration section={s.id}/>{(s.steps||s.items)&&<Points items={(s.steps||s.items||[]).map(v=>({title:v.title,text:<Text value={v.body}/>}))}/ >}{i===content.sections.length-1&&<a className="ss-primary" href="#tool">{t.back}</a>}</Section></Fragment>)}</main><SiteFooter route={route} config={config}/></>}
