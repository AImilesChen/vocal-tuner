import { Section, Faq, Points } from '@/components/Layout';
import { SiteHeader, SiteFooter } from '@/components/site/SiteChrome';
import { RangeTest } from '@/components/range/RangeTest';
import { Text } from './HomePage';
import type { NativeRouteProps } from './registry';

function OctaveExample() {
  return <figure className="range-example">
    <figcaption>Example range <strong>A2 to E4</strong></figcaption>
    <div className="range-intervals">
      <div><b>A2</b><span>12 semitones</span></div>
      <div><b>A3</b><span>7 semitones</span></div>
      <b>E4</b>
    </div>
  </figure>;
}

export function RangePage({route, content, config}: NativeRouteProps) {
  return <>
    <SiteHeader route={route} config={config}/>
    <main id="main" className="vocal-home range-page">
      <RangeTest title={content.h1}/>
      {content.sections.map((section,i) => <Section key={section.id} id={section.id} title={section.title} band={i%2===1}>
        {i===0 && <p>{content.toolHint} <Text value={content.heroText ?? ''}/></p>}
        {section.body && <p><Text value={section.body}/></p>}
        {section.id==='understand' && <OctaveExample/>}
        <Points ordered={!!section.steps} items={(section.steps??section.items??[]).map(item=>({
          title:item.title, text:<Text value={item.body}/>
        }))}/>
      </Section>)}
      <Section id="faq" title="Vocal range test FAQ">
        <Faq items={(content.faq??[]).map(item=>({question:item.question, answer:<Text value={item.answer}/>}))}/>
        <a href="#range-test" className="ss-primary">Back to the test</a>
      </Section>
      <nav aria-label="Related singing tools" className="range-related">
        <a href="/">Check your singing pitch ↗</a>
        <a href="/?target=C4#tool">Practice middle C ↗</a>
        <a href="#voice-chart">Compare voice types ↑</a>
      </nav>
    </main>
    <SiteFooter route={route} config={config}/>
  </>;
}
