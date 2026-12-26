import { ArrowUp, Square, Volume2 } from 'lucide-react';
import { note } from '../tuner/pitch';
import { keyCenter, overlap, voiceRanges, whiteKeys } from './measurement';

type Interval = readonly [number, number];
type Props = {
  result: Interval | null;
  busy: boolean;
  playing: number | null;
  play: (midi: number) => void;
};
const ticks = whiteKeys.filter(m => m % 12 === 0);
const pos = (m: number) => keyCenter(m)*100+'%';
const describe = ([a,b]: Interval) => a===b ? note(a) : note(a)+'–'+note(b);

function Track({limits, shared}: {limits: Interval; shared?: Interval | null}) {
  function bar([a,b]: Interval, name: string) {
    return <i className={name} style={{left:pos(a),right:(1-keyCenter(b))*100+'%'}}/>;
  }
  return <div className="voice-track" aria-hidden="true">
    {ticks.map(m=><span key={m} style={{left:pos(m)}}/>)}
    {bar(limits,'voice-bar')}
    {shared && bar(shared,'voice-match')}
  </div>;
}

export function VoiceChart({result,busy,playing,play}: Props) {
  function tone(m: number, label: string) {
    const active = playing === m;
    return <button type="button" key={m} onClick={()=>play(m)} disabled={busy}
      aria-label={(active?'Stop ':'Play ')+note(m)+' for '+label} data-active={active}>
      {active?<Square fill="currentColor"/>:<Volume2/>}{note(m)}
    </button>;
  }
  return <section className="voice-chart ss-full" id="voice-chart" aria-labelledby="voice-title" tabIndex={-1}>
    <div className="voice-wrap">
      <h2 id="voice-title">Vocal range chart by voice type</h2>
      <p>Compare your range with six vocal parts. Select a note to hear it. C4 is middle C.</p>
      <div className="voice-panel">
        <div className="voice-key">
          <span>Reference range</span>
          {result && <span>Shared notes</span>}
          <a href="#range-test"><ArrowUp size={16}/>{result?'Edit range':busy?'Return to test':'Take the test'}</a>
        </div>
        <div className="voice-row voice-scale" aria-hidden="true">
          <div>
            {whiteKeys.map((m,i)=><i key={m} className={whiteKeys[i+1]===m+2?'has-sharp':''}/>)}
            {ticks.map(m=><b key={m} style={{left:pos(m)}}>{note(m)}</b>)}
          </div>
        </div>
        {result && <div className="voice-row voice-user">
          <strong>Your range</strong>
          <Track limits={result}/>
          <div className="voice-tones">{result.map(m=>tone(m,'your range'))}</div>
        </div>}
        {voiceRanges.map(([label,start,end])=>{
          const shared = result && overlap(result[0],result[1],start,end);
          return <div className="voice-row" key={label}>
            <strong>{label}{result && <small>{shared?'Shared '+describe(shared):'No overlap'}</small>}</strong>
            <Track limits={[start,end]} shared={shared}/>
            <div className="voice-tones">{tone(start,label)}{tone(end,label)}</div>
          </div>;
        })}
        <p role="status">{busy ? 'Finish the microphone test to compare your range and play notes.' :
          result ? 'Your range spans '+describe(result)+'. Shared notes show where the intervals overlap, including notes you may have skipped.' :
          'Complete the microphone test or choose two notes in Manual to see your range here.'}</p>
      </div>
      <p>These are <a href="https://yalelibrary.atlassian.net/wiki/spaces/YMD/pages/202030334/Vocal%2Branges%2Bfor%2Bmusic%2Bcataloging">Yale Library’s reference ranges for cataloging music</a>. Individual parts vary. Overlap alone can’t tell you your voice type.</p>
    </div>
  </section>;
}
