import {Section,Faq,Points} from '@/components/Layout';
import {SiteHeader,SiteFooter} from '@/components/site/SiteChrome';
import {MatchingTest} from '../matching/MatchingTest';
import {Text} from './HomePage';
import type {NativeRouteProps} from './registry';

export function MatchingPage({route,config,content}:NativeRouteProps){
  return <>
    <SiteHeader config={config} route={route}/>
    <main id="main" className="vocal-home">
      <MatchingTest title={content.h1}/>
      {content.sections.map((s,i)=><Section key={s.id} id={s.id} title={s.title} band={i%2===1}>
        {s.body&&<p><Text value={s.body}/></p>}
        <Points ordered={!!s.steps} items={(s.steps??s.items??[]).map(it=>({
          title:it.title,text:<Text value={it.body}/>
        }))}/>
      </Section>)}
      <Section id="related-tools" title="More singing tools">
        <p>Use the <a href="/">vocal tuner</a> to follow your pitch through a whole phrase and compare two takes. If you keep struggling with the highest or lowest notes, try the <a href="/vocal-range-test/">vocal range test</a>. Choose Practice in my range to bring your results back here.</p>
      </Section>
      <Section id="faq" title="Pitch matching test FAQ">
        <Faq items={(content.faq??[]).map(it=>({question:it.question,answer:<Text value={it.answer}/>}))}/>
        <a className="ss-primary" href="#matching-test">Back to the test</a>
      </Section>
    </main>
    <SiteFooter config={config} route={route}/>
  </>
}
