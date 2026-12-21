import {SiteHeader, SiteFooter} from '@/components/site/SiteChrome';
import {CookieButton} from '../AnalyticsTags';
import {Text} from './HomePage';
import type {NativeRouteProps} from './registry';

export function InfoPage({config,route,content}:NativeRouteProps){
  return <>
    <SiteHeader config={config} route={route}/>
    <main id="main" className="vt-info">
      <header>
        <h1>{content.h1}</h1>
        <p>{content.heroText}</p>
        {route.path==='/about/' ? <a className="vt-solid" href="/">Open tuner</a> :
          <small>Updated <time dateTime="2026-12-21">December 21, 2026</time></small>}
        {route.path==='/cookies/' && <CookieButton/>}
      </header>
      <div className="vt-columns">
        <nav aria-label="On this page">{content.sections.map(s=>
          <a key={s.id} href={'#'+s.id}>{s.title}</a>)}</nav>
        <article>{content.sections.map(s=>
          <section key={s.id} id={s.id}><h2>{s.title}</h2><p><Text value={s.body}/></p></section>)}
          <a href="#main">Back to top ↑</a>
        </article>
      </div>
    </main>
    <SiteFooter config={config} route={route}/>
  </>;
}
