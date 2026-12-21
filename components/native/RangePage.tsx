import { HeroTool, Section, Faq, Points } from '@/components/Layout';
import { SiteHeader, SiteFooter } from '@/components/site/SiteChrome';
import { RangeTest } from '@/components/range/RangeTest';
import { Text } from './HomePage';
import type { NativeRouteProps } from './registry';

export function RangePage({route, content, config}: NativeRouteProps) {
  return <>
    <SiteHeader route={route} config={config}/>
    <main id="main" className="vocal-home range-page">
      <HeroTool title={content.h1} intro={content.heroText}>
        <p className="vt-hint">{content.toolHint}</p>
        <RangeTest/>
      </HeroTool>
      {content.sections.map((section,i) => <Section key={section.id} id={section.id} title={section.title} band={i===1}>
        {section.body && <p><Text value={section.body}/></p>}
        <Points items={(section.steps??section.items??[]).map(item=>({
          title:item.title, text:<Text value={item.body}/>
        }))}/>
      </Section>)}
      <Section title="Vocal range test FAQ">
        <Faq items={(content.faq??[]).map(item=>({question:item.question, answer:<Text value={item.answer}/>}))}/>
        <a href="#range-test" className="ss-primary">Back to the test</a>
      </Section>
    </main>
    <SiteFooter route={route} config={config}/>
  </>;
}
