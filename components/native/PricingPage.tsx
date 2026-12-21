import {SubscribeButton} from "@/components/practice/StripeBilling";
import {ArrowRight, Check} from 'lucide-react';
import {Section, Faq} from '@/components/Layout';
import {SiteHeader, SiteFooter} from '@/components/site/SiteChrome';
import contract from '@/lib/review-offer-contract.json';
import {Text} from './HomePage';
import type {NativeRouteProps} from './registry';

// Use the same price contract as the server-side sandbox.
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
const freeBenefits = ['Real-time pitch tracking', 'Compare two takes', 'Vocal range test'];
const proBenefits = ['Save practice history', 'Compare across days', 'Download reports'];

function SoundWave({name}: {name: string}) {
  const url = '/pricing/' + name;
  const image = <img src={url+'-1440.webp'} width={1440} height={480} alt=""
    srcSet={url+'-600.webp 600w, '+url+'-1440.webp 1440w'}
    sizes="(max-width: 740px) 48vw, (max-width: 960px) 340px, (max-width: 1540px) 31vw, 480px"/>;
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
    <section className="price-plans" id="plans" aria-label={section.title}>
      {plans.map(({wave,amount,period},i)=>{
        const plan = section.items![i];
        return <article key={wave} className={'price-card price-'+wave} aria-labelledby={'price-'+wave}>
          <h2 id={'price-'+wave}>{plan.title}</h2>
          <p className="price-amount">
            <strong>{amount ? usd(amount) : '$0'}</strong>
            {period && <span> / {period}</span>}
          </p>
          {period==='year' && <>
            <span className="price-badge">Save {percent}%</span>
            <p className="price-saving">Save {usd(savings)} a year</p>
          </>}
          <SoundWave name={wave}/>
          <ul>{(period ? proBenefits : freeBenefits).map(label=>
            <li key={label}><Check aria-hidden="true"/>{label}</li>
          )}</ul>
          <p className="price-compact">{plan.body}</p>
          {period ? <SubscribeButton tier={period==='year'?'review-year':'review'}/> :
            <div className="price-actions">
              {content.ctas.map(({label,href})=><a href={href} key={href}>
                {label}{href==='/' && <ArrowRight aria-hidden="true"/>}
              </a>)}
            </div>}
        </article>;
      })}
    </section>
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
          {s.table && <table aria-label={s.title}>
            <thead><tr>{s.table.columns.map(col=><th scope="col" key={col}>{col}</th>)}</tr></thead>
            <tbody>{s.table.rows.map(({cells})=><tr key={cells[0]}>
              <th scope="row">{cells[0]}</th>
              {cells.slice(1).map((cell,i)=><td key={i}>{cell}</td>)}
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
