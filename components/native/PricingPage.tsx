import {PricingProvider, SubscribeButton} from "@/components/practice/StripeBilling";
import {ArrowDown, ArrowRight, ArrowUpRight, Check} from 'lucide-react';
import {Section, Faq} from '@/components/Layout';
import {SiteHeader, SiteFooter} from '@/components/site/SiteChrome';
import contract from '@/lib/review-offer-contract.json';
import {Text} from './HomePage';
import type {NativeRouteProps} from './registry';

// Use the same price contract as the subscription checkout.
const monthly = Math.round(contract.tiers.review.priceUsd * 100);
const yearly = Math.round(contract.tiers['review-year'].priceUsd * 100);
const savings = monthly * 12 - yearly;
const percent = Math.round(100 * savings / (monthly * 12));
const usd = (cents: number) => '$' + (cents / 100).toFixed(2);
const plans = [
  {wave:'free', amount:0, period:''},
  {wave:'month', amount:monthly, period:'month'},
  {wave:'year', amount:yearly, period:'year'},
];
const freeBenefits = ['Real-time pitch tracking', 'Compare two takes'];
const proBenefits = ['Save 30 sessions per month', 'Compare across days', 'Export 10 PDFs per month'];

function SoundWave({name}: {name: string}) {
  const url = '/pricing/' + name;
  const image = <img src={url+'-1440.webp'} width={1440} height={480} alt=""
    srcSet={url+'-600.webp 600w, '+url+'-1440.webp 1440w'}
    sizes="(max-width: 799px) 42vw, (max-width: 1200px) 31vw, 370px"/>;
  return <div className="price-wave" aria-hidden="true">
    {image}
    <div className="price-shimmer">{image}</div>
  </div>;
}

function PricingHero({content}: Pick<NativeRouteProps, 'content'>) {
  const section = content.sections.find(s=>s.id==='plans')!;
  return <div className="price-stage">
    <div className="price-intro">
      <h1>{content.h1}</h1>
      <p>{content.heroText}</p>
    </div>
    <PricingProvider>
    <section className="price-plans" id="plans" aria-label={section.title}>
      {plans.map(({wave,amount,period},i)=>{
        const plan = section.items![i];
        return <article key={wave} className={'price-card price-'+wave} aria-labelledby={'price-'+wave}>
          <h2 id={'price-'+wave}>{plan.title}</h2>
          <p className="price-amount">
            <strong>{amount ? usd(amount) : '$0'}</strong>
            {period && <span> / {period}</span>}
          </p>
          {period==='year' && <span className="price-badge">Save {percent}%</span>}
          <p className="price-caption">
            {period==='year' ? 'Save '+usd(savings)+' a year · Tax included' : period ? 'Billed monthly · Tax included' : 'No account needed'}
          </p>
          <SoundWave name={wave}/>
          <ul>{(period ? proBenefits : freeBenefits).map(label=>
            <li key={label}><Check aria-hidden="true"/>{label}</li>
          )}
            {!period && <li><Check aria-hidden="true"/><a href={content.ctas[1].href}>
              {content.ctas[1].label}<ArrowUpRight aria-hidden="true"/>
            </a></li>}
          </ul>
          <p className="price-compact"><Text value={plan.body}/></p>
          {period ? <><small className="vt-cycle"><span>Tax included · </span>Auto-renews {period==='year'?'yearly':'monthly'} · Cancel anytime</small>
            <SubscribeButton tier={period==='year'?'review-year':'review'}/></> :
            <div className="price-actions">
              <a href={content.ctas[0].href}>{content.ctas[0].label}<ArrowRight aria-hidden="true"/></a>
            </div>}
        </article>;
      })}
    </section>
    </PricingProvider>
    <div className="price-foot">
      <p>Total prices in USD include any applicable tax. <a href="/terms/#billing">Subscription terms</a></p>
      <nav aria-label="Pricing sections">
        <a href="#comparison">Compare plans <ArrowDown aria-hidden="true"/></a>
        <a href="#faq">Pricing FAQ <ArrowDown aria-hidden="true"/></a>
      </nav>
    </div>
  </div>;
}

export function PricingPage({content,config,route}: NativeRouteProps) {
  return <>
    <SiteHeader route={route} config={config}/>
    <main id="main" className="vocal-home vt-pricing">
      <PricingHero content={content}/>
      {content.sections.filter(s=>s.id!=='plans').map(s=>
        <Section id={s.id} key={s.id} title={s.title}>
          {s.body && <p><Text value={s.body}/></p>}
          {s.items && <div className="price-guide">{s.items.map(item=>
            <div key={item.title}><h3>{item.title}</h3><p><Text value={item.body}/></p></div>
          )}</div>}
          {s.table && <table aria-label={s.title}>
            <thead><tr>{s.table.columns.map(col=><th scope="col" key={col}>{col}</th>)}</tr></thead>
            <tbody>{s.table.rows.map(({cells})=><tr key={cells[0]}>
              <th scope="row">{cells[0]}</th>
              {cells.slice(1).map((cell,i)=><td key={i}>{cell==='—'?<span aria-label="Not included" role="img">—</span>:cell}</td>)}
            </tr>)}</tbody>
          </table>}
          {s.id==='faq' && content.faq && <Faq items={content.faq.map(f=>({
            question:f.question,answer:<Text value={f.answer}/>
          }))}/>}
        </Section>
      )}
    </main>
    <SiteFooter route={route} config={config}/>
  </>;
}
