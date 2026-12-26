import {Headphones,History,ArrowRight, ArrowUp, ArrowUpRight, AudioLines, Bookmark, CalendarDays, ChartNoAxesCombined, ChevronDown, Clock3, Crosshair, Eye, FileDown, FileText} from 'lucide-react';
import {SiteHeader, SiteFooter} from '@/components/site/SiteChrome';
import {MatchingLink} from '../matching/MatchingLink';
import {Monitor} from '@/components/tuner/Monitor';
import {uiStringsFor} from '@/lib/ui-strings';
import type {NativeRouteProps} from './registry';

export function Text({value}:{value:string}){
  return <>{value.split(/(\[[^\]]+\]\([^)]+\))/).map((s,i)=>{
    const match=s.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    return match?<a key={i} href={match[2]}>{match[1]}</a>:s;
  })}</>;
}

const steps=['guide-mic','guide-target','guide-takes'];
const benefits=[Bookmark,ChartNoAxesCombined,FileDown];
const stats=[[AudioLines,'12','Practices'],[Clock3,'28 min','Practice time'],[CalendarDays,'7','Practice days']] as const;

function Art({name,alt='',lazy=true}:{name:string;alt?:string;lazy?:boolean}){
  return <img src={'/home/'+name+'.webp'} alt={alt} loading={lazy?'lazy':'eager'} decoding="async"/>;
}

function Readout(){
  return <figure className="home-readout">
    <div className="home-wave" aria-hidden="true"/>
    <p><strong>A4</strong><span>440.0 Hz <em>0 cents</em></span></p>
    <figcaption><span><b>Note</b>What you sing</span><span><b>Hertz</b>Frequency</span><span><b>Cents</b>Pitch difference</span></figcaption>
  </figure>;
}

function PitchMeter(){
  return <figure className="home-panel home-meter">
    <figcaption><Crosshair/>Target A4 <span>440 Hz</span></figcaption>
    <div className="home-examples">
      {[
        ['flat','Flat','435 Hz','−20 cents'],
        ['in-tune','In tune','440 Hz','0 cents'],
        ['sharp','Sharp','445 Hz','+20 cents']
      ].map(([id,label,hz,cents])=><div className={'home-example '+id} key={id}>
        <Art name={id}/><b>{label}</b><strong>{hz}</strong><small>{cents}</small>
      </div>)}
    </div>
  </figure>;
}

function Chart({history=false}:{history?:boolean}){
  return <figure className={'home-panel '+(history?'home-history-chart':'home-takes')}>
    <div className="home-panelhead">
      <h3>{history?'Practice history':'A4 warm-up'}</h3>
      {history?<span className="home-sample"><Eye/>Sample preview</span>:
        <div className="home-legend"><span>Take 1</span><span>Take 2</span></div>}
    </div>
    {history&&<>
      <div className="home-stats">{stats.map(([Icon,count,label])=><div key={label}><Icon/><span><b>{count}</b>{label}</span></div>)}</div>
      <div className="home-panelhead"><b>A4 warm-up</b><div className="home-legend history"><span>Dec 14</span><span>Dec 21</span></div></div>
    </>}
    <p className="home-axis">Pitch deviation in cents</p>
    <Art name={history?'cross-day':'two-takes'} alt={history?
      'The Dec 14 take ends 20 cents flat. The Dec 21 take ends 2 cents flat.':
      'The solid first take ends 23 cents flat. The dashed second take ends 3 cents sharp.'}/>
    {history?<figcaption className="home-gain"><Crosshair/><span><em>18 cents closer</em> at the finish</span></figcaption>:
      <figcaption className="home-results"><span>Take 1 <b>−23 cents</b></span><span>Take 2 <b>+3 cents</b></span></figcaption>}
  </figure>;
}

export function HomePage({route,content,config}:NativeRouteProps){
  const t=uiStringsFor(config.language);
  const [guide,definition,pitch,takes,progress,range,drift,correction,end]=content.sections;
  return <>
    <SiteHeader route={route} config={config}/>
    <main id="main" className="vocal-home">
      <Monitor t={t} title={content.h1} intro={content.heroText}/>
      <nav aria-label="More practice tools" className="vt-more-tools">
        <a href="/vocal-range-test/"><AudioLines/>Vocal Range Test<ArrowRight/></a>
        <a href="/pitch-matching-test/"><Headphones/>Pitch Matching Test<ArrowRight/></a>
        <a href="/singing-practice-tracker/"><History/>Practice history<ArrowRight/></a>
      </nav>
      <div className="home-editorial">
        <section id={guide.id} className="home-tint"><div className="home-wrap home-guide">
          <h2>{guide.title}</h2>
          <ol>{guide.steps?.map((step,i)=><li key={step.title}>
            {i===1?<picture><source media="(max-width: 700px)" srcSet="/home/guide-target-mobile.webp"/><Art name={steps[i]}/></picture>:<Art name={steps[i]}/>}
            <div><h3>{step.title}</h3><p>{step.body}</p></div>
          </li>)}</ol>
        </div></section>
        <section id={definition.id} className="home-wrap home-pair">
          <div className="home-copy"><h2>{definition.title}</h2><p>{definition.body}</p>
            {definition.items?.map(item=><p key={item.title}>{item.body}</p>)}
            <a className="home-jump" href="#tool">Check my singing pitch <ArrowUp/></a>
          </div><Readout/>
        </section>
        <section id={pitch.id} className="home-tint"><div className="home-wrap home-pair home-reverse">
          <div className="home-copy"><h2>{pitch.title}</h2><p>{pitch.body}</p>
            {pitch.items?.map(item=><p key={item.title}>{item.body}</p>)}
            <div className="pm-related"><a className="home-jump" href="/vocal-range-test/">Find a comfortable vocal range <ArrowUpRight/></a><MatchingLink/></div>
          </div><PitchMeter/>
        </div></section>
        <section id={takes.id} className="home-wrap home-pair">
          <div className="home-copy"><h2>{takes.title}</h2><p>{takes.body}</p>
            {takes.items?.map(item=><p key={item.title}>{item.body}</p>)}
            <a className="home-jump" href="#tool">Practice with the tuner <ArrowUp/></a>
          </div><Chart/>
        </section>
        <section id={progress.id} className="home-tint"><div className="home-wrap home-pair home-reverse">
          <div className="home-copy"><h2>{progress.title}</h2><p>{progress.body}</p>
            <ul>{progress.items?.map((item,i)=>{const Icon=benefits[i];return <li key={item.title}><Icon/>{item.title}</li>})}</ul>
            <div className="home-actions"><a className="home-primary" href="/pricing/">Explore Pro <ArrowRight/></a>
              <a className="home-jump" href="/history/#sample/report"><FileText/>View sample report</a>
            </div>
          </div><Chart history/>
        </div></section>
        <section id={range.id} className="home-wrap home-pair">
          <div className="home-copy"><h2>{range.title}</h2><p>{range.body}</p>
            <a className="home-jump" href="/vocal-range-test/">Take the Vocal Range Test <ArrowUpRight/></a>
          </div>
          <figure className="home-panel home-piano"><Art name="range" alt="Piano with E3 and E5 marked, spanning two octaves."/>
            <figcaption><span>Lowest note</span><span>Example range</span><span>Highest note</span></figcaption>
          </figure>
        </section>
        <div className="home-wrap home-lessons">
          {[drift,correction].map(part=><section key={part.id} id={part.id}>
            <h2>{part.title}</h2><p>{part.body}</p>
            {part.items?.map(item=><p key={item.title}><Text value={item.body}/></p>)}
          </section>)}
        </div>
        <section className="home-tint" id="faq"><div className="home-wrap home-questions">
          <div><h2>Vocal tuner FAQ</h2><a href="/contact/" className="home-jump">Contact support <ArrowUpRight/></a></div>
          <div>{content.faq?.map(({question,answer},i)=><details key={question} open={i===0?true:undefined}>
            <summary>{question} <ChevronDown/></summary><p><Text value={answer}/></p>
          </details>)}</div>
        </div></section>
        <section className="home-closing" id={end.id}><h2>{end.title}</h2><a className="home-primary" href="#tool"><ArrowUp/>Back to tuner</a></section>
      </div>
    </main>
    <SiteFooter route={route} config={config}/>
  </>;
}
