'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, Circle, CircleCheck, Copy, Mic, RotateCcw, Square, Volume2 } from 'lucide-react';
import { hz, note } from '../tuner/pitch';
import { HIGH, LOW, keyCenter, pitches, spanText, whiteKeys } from './measurement';
import { MatchingLink } from '../matching/MatchingLink';
import { VoiceChart } from './VoiceChart';
import { useRangeAudio } from './useRangeAudio';
import { trackVocalAction } from '@/lib/vocal-analytics';

type Key = number | null;

function LiveNote({pitch, progress}: {pitch: Key; progress: number}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 800, 800);
    ctx.lineWidth = 9;
    for (let i=0; i<80; i++) {
      const angle = Math.PI * (.75 + i / 79 * 1.5);
      const x = Math.cos(angle), y = Math.sin(angle);
      ctx.strokeStyle = i < Math.round(progress * 80) ? '#70f5cd' : '#384554';
      ctx.beginPath();
      ctx.moveTo(400 + 362*x, 400 + 362*y);
      ctx.lineTo(400 + 396*x, 400 + 396*y);
      ctx.stroke();
    }
  }, [progress]);
  return <div className="range-live" aria-live="off">
    <div className="range-dial">
      <canvas ref={canvas} width="800" height="800" role="progressbar" aria-label="Time held"
        aria-valuenow={Math.round(progress*100)} aria-valuemin={0} aria-valuemax={100}/>
      <span>Now singing</span>
      <strong>{pitch===null?'—':note(pitch)}</strong>
      <b>{pitch===null?'—':hz(pitch).toFixed(1)} Hz</b>
      <small>{progress===1?<><Check/>Note held</>:pitch===null?'Listening…':'Hold steady'}</small>
    </div>
  </div>;
}

function Keyboard({low, high, current}: {low: Key; high: Key; current: Key}) {
  const full = low!==null && high!==null;
  const distance = full ? high-low : 0;
  function color(m: number) {
    const base = m === low ? 'low' : m === high ? 'high'
      : full && m > low && m < high ? 'inside' : '';
    return base + (current === m ? ' current' : '');
  }
  return <>
    <div className="range-axis">
      {full ? <>
        <div className="range-bracket" aria-hidden="true"
          style={{left:keyCenter(low)*100+'%',right:(1-keyCenter(high))*100+'%'}}/>
        <span style={{left:'clamp(4em, '+((keyCenter(low)+keyCenter(high))*50)+'%, 100% - 4em)'}}>
          {distance} {distance===1?'semitone':'semitones'}
        </span>
      </> : <div className="range-scale" aria-hidden="true">
        {pitches.map(m=><i key={m} style={{left:keyCenter(m)*100+'%',backgroundColor:
          'hsl('+ (189 - Math.pow((m-LOW)/(HIGH-LOW),2)*150) +' 90% 68%)'}}/>)}
      </div>}
    </div>
    <div className="range-keys" aria-hidden="true">
      {whiteKeys.map((m,i) => <div key={m} data-midi={m} className={'natural ' + color(m)}>
        {m%12===0 && <span>{note(m)}</span>}
        {whiteKeys[i+1]===m+2 && <i data-midi={m+1} className={'accidental ' + color(m+1)}/>}
      </div>)}
    </div>
    <div className="range-limits"><span>{note(LOW)}</span><span>{note(HIGH)}</span></div>
  </>;
}

function Endpoint({label, value}: {label: string; value: Key}) {
  return <div className="range-end" data-empty={value===null}>
    <span>{label}</span>
    <strong>{value === null ? '—' : note(value)}</strong>
    <small>{value === null ? '— Hz' : hz(value).toFixed(1)+' Hz'}</small>
  </div>;
}

export function RangeTest({title}: {title: string}) {
  const audio = useRangeAudio();
  const {notes, phase, live, playing} = audio;
  const [manual,setManual] = useState(false);
  const [first,setFirst] = useState<Key>(null);
  const [last,setLast] = useState<Key>(null);
  const [copied,setCopied] = useState('');
  const busy = phase === 'request' || phase === 'listening';
  const low = manual ? first : notes[0] ?? null;
  const high = manual ? last : notes.length > 1 ? notes.at(-1)! : null;
  const invalid = low !== null && high !== null && high <= low;
  const distance = high !== null && low !== null && !invalid ? high-low : 0;
  const manualComplete = useRef(false);
  useEffect(() => {
    const complete = manual && distance > 0;
    if (complete && !manualComplete.current) trackVocalAction('range_complete', 'vocal-range-test', 'manual');
    manualComplete.current = complete;
  }, [manual, distance]);
  const result = distance ? note(low!)+' – '+note(high!)+' · '+spanText(distance) : '';
  const feedback = audio.error || (invalid ? 'Choose a high note above the low note.'
    : phase === 'request' ? 'Allow microphone access to start the test.'
    : manual ? distance ? '' : 'Choose two notes you can sing comfortably. Play each one to check.'
    : phase === 'listening' ? notes.length === 0 ? 'Sing one clear note and hold it for half a second.'
      : notes.length === 1 ? 'One note captured. Now hold a different note.'
      : 'Sing lower or higher to extend your range.'
    : phase === 'finished' && !notes.length ? 'No steady note detected. Try a quieter room or use manual mode.'
    : notes.length === 1 ? 'Hold a second note to measure your span.'
    : distance ? ''
    : 'Hold a comfortable note for half a second.');

  function changeMode(next: boolean) {
    if (next === manual) return;
    audio.stop('idle');
    setManual(next);
    setCopied('');
  }
  function reset() {
    audio.stop('idle');
    if (manual) { setFirst(null); setLast(null); }
    else audio.setNotes([]);
    setCopied('');
  }
  function input(label:string, value:Key, change:(m:Key)=>void) {
    return <div className="range-picker">
      <label>{label}
        <select value={value ?? ''} onChange={e=>{
          audio.stop('idle');
          setCopied('');
          change(e.target.value ? Number(e.target.value) : null);
        }}>
          <option value="">Select</option>
          {pitches.map(m=><option value={m} key={m}>{note(m)}</option>)}
        </select>
      </label>
      <button type="button" disabled={value===null} onClick={()=>value!==null && audio.play(value)}
        aria-label={(value!==null && playing===value?'Stop ':'Play ')+label.toLowerCase()}>
        {value!==null && playing===value?<><Square fill="currentColor"/> Stop</>:<><Volume2/> Play</>}
      </button>
    </div>;
  }


  const listening = phase==='listening';
  const complete = !busy && !!distance && !audio.error;
  const status = phase==='request'?'Starting…':listening?'Listening':complete?'Complete':manual?'': 'Mic off';
  const remove = (m: number) => <button type="button" onClick={()=>{
    audio.stop('idle');
    setCopied('');
    audio.setNotes(notes.filter(v=>v!==m));
  }}>Remove {note(m)}</button>;

  return <>
  <section className="range-tool monitor" data-keep-practice={manual||busy||notes.length>0} data-manual={manual} id="range-test" aria-label="Vocal range calculator"
    data-state={audio.error||invalid?'error':busy?'working':distance?'success':'idle'}>
    <div className="vt-head">
      <div className="vt-title">
        <h1>{title}</h1>
        {status && <span className={'vt-status'+(listening||complete?' on':'')} role="status">
          {complete?<CircleCheck fill="currentColor" stroke="var(--background)"/>:<Circle fill="currentColor"/>}{status}
        </span>}
      </div>
      <div className="range-switch vt-mode" role="group" aria-label="Test method">
        <button type="button" aria-pressed={!manual} onClick={()=>changeMode(false)}>Microphone</button>
        <button type="button" aria-pressed={manual} onClick={()=>changeMode(true)}>Manual</button>
      </div>
    </div>
    <div className="range-instrument">
      {listening && <LiveNote pitch={live.pitch} progress={live.progress}/>}
      <div className="range-display">
        <div className="range-endpoints">
          <Endpoint label="Lowest note" value={low}/>
          <div className="range-span">
            <span>Your range</span>
            <strong>{distance ? (distance / 12).toFixed(2).replace(/\.?0+$/,'') : '—'}</strong>
            <small>{distance===12?'octave':'octaves'}</small>
          </div>
          <Endpoint label="Highest note" value={high}/>
        </div>
        <Keyboard low={invalid?null:low} high={invalid?null:high} current={playing??(live.pitch===null?null:Math.round(live.pitch))}/>
      </div>
    </div>
    {manual && <div className="range-pickers">
      {input('Low note',first,setFirst)}
      {input('High note',last,setLast)}
    </div>}
    {!busy && (!!distance || (!manual && notes.length>0)) && <div className="range-correct">
      {!manual && low!==null && remove(low)}
      {!!distance && <div className="range-summary" aria-live="polite">
        <strong>{copied.startsWith('Select')?result:spanText(distance)}</strong>
        {copied && <span>{copied}</span>}
      </div>}
      {!manual && high!==null && remove(high)}
    </div>}
    <div className="range-bottom">
      {feedback && <p className="range-feedback" role="status">{feedback}</p>}
      <div className="vt-controls">
        <div className="range-actions vt-actions">
          {!manual&&<button type="button" className="primary" onClick={()=>{
            setCopied('');
            if (busy) audio.stop(phase==='request'?'idle':'finished');
            else audio.listen();
          }}>
            {busy?<Square fill="currentColor"/>:<Mic/>}
            {phase==='request'?'Cancel':listening?'Finish test':phase==='error'?'Retry microphone':notes.length?'Continue test':'Start range test'}
          </button>}
          {!busy && !!distance && <button type="button" onClick={async()=>{
            try{await navigator.clipboard.writeText('Vocal range: '+result);setCopied('Copied')}
            catch{setCopied('Select the result above to copy it.')}
          }}><Copy/>Copy result</button>}
          {!busy && (low!==null||high!==null) && <button type="button" onClick={reset}><RotateCcw/>Reset</button>}
        </div>
        {!manual && <p>Audio stays on your device.</p>}
      </div>
    </div>
    {!busy && !!distance && <div className="range-follow"><a className="range-compare" href="#voice-chart">Compare voice types ↓</a><MatchingLink range={[low!,high!]} stop={()=>audio.stop('idle')}/></div>}
  </section>
  <VoiceChart busy={busy} result={!busy && distance ? [low!, high!] : null} playing={playing} play={audio.play}/>
  </>;
}
