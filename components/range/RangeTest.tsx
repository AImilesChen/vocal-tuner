'use client';
import { useState } from 'react';
import { hz, note } from '../tuner/pitch';
import { pitches, spanText } from './measurement';
import { useRangeAudio } from './useRangeAudio';

type Key = number | null;
const white = pitches.filter(m => !note(m).includes('♯'));

function Keyboard({low, high, current}: {low: Key; high: Key; current: Key}) {
  // One equal-width column per natural key. Accidentals sit on its right edge.
  function color(m: number) {
    if (current === m) return 'current';
    if (m === low || m === high) return 'end';
    return low !== null && high !== null && m > low && m < high ? 'inside' : '';
  }
  return <div className="range-keys" aria-hidden="true">
    {white.map(m => <div key={m} className={'natural ' + color(m)}>
      {note(m).startsWith('C') && <span>{note(m)}</span>}
      {note(m+1).includes('♯') && m < white[white.length-1] &&
        <i className={'accidental ' + color(m+1)}/>}
    </div>)}
  </div>;
}

function Endpoint({label, value}: {label: string; value: Key}) {
  return <div className="range-end">
    <span>{label}</span>
    <strong>{value === null ? '—' : note(value)}</strong>
    <small>{value === null ? '— Hz' : hz(value).toFixed(1)+' Hz'}</small>
  </div>;
}

export function RangeTest() {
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
  const result = distance ? note(low!)+' – '+note(high!)+' · '+spanText(distance) : '';
  const feedback = audio.error || (invalid ? 'Choose a high note above the low note.'
    : phase === 'request' ? 'Allow microphone access to start the test.'
    : manual ? 'Choose two notes you can sing comfortably. Play each one to check.'
    : phase === 'listening' ? notes.length === 0 ? 'Sing one clear note and hold it for half a second.'
      : notes.length === 1 ? 'One note captured. Now hold a different note.'
      : 'Try another note or finish to review your range.'
    : phase === 'finished' && !notes.length ? 'No steady note detected. Try a quieter room or use manual mode.'
    : notes.length === 1 ? 'Hold a second note to measure your span.'
    : distance ? 'Your result is ready. Continue to extend it or reset for a new test.'
    : 'Start with a comfortable note. Hold it for half a second.');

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
        {value!==null && playing===value?'Stop':'Play'}
      </button>
    </div>;
  }

  return <section className="range-tool" id="range-test" aria-label="Vocal range calculator"
    data-state={phase==='error'?'error':busy?'working':distance?'success':'idle'}>
    <div className="range-switch" role="group" aria-label="Test method">
      <button type="button" aria-pressed={!manual} onClick={()=>changeMode(false)}>Microphone</button>
      <button type="button" aria-pressed={manual} onClick={()=>changeMode(true)}>Manual</button>
    </div>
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
      <div className="range-axis"><span>A1</span><span>{distance ? distance+(distance===1?' semitone':' semitones') : 'Low to high'}</span><span>G6</span></div>
    </div>
    {manual && <div className="range-pickers">
      {input('Low note',first,setFirst)}
      {input('High note',last,setLast)}
    </div>}
    {phase==='listening' && <div className="range-live" aria-live="off">
      <div><span>Now singing</span><strong>{live.pitch===null?'—':note(live.pitch)}</strong></div>
      <div className="range-progress">
        <span>{live.progress===1?'Note held':live.pitch===null?'Listening…':'Hold steady'}</span>
        <progress value={live.progress} max={1} aria-label="Time held"/>
      </div>
    </div>}
    <p className="range-feedback" role="status">{feedback}</p>
    <div className="range-actions">
      {!manual&&<button type="button" className="ss-primary" onClick={()=>{
        setCopied('');
        if (busy) audio.stop(phase==='request'?'idle':'finished');
        else audio.listen();
      }}>{phase==='request'?'Cancel':phase==='listening'?'Finish test':phase==='error'?'Retry microphone':notes.length?'Continue test':'Start range test'}</button>}
      {!busy && !!distance && <button type="button" onClick={async()=>{
        try{await navigator.clipboard.writeText('Vocal range: '+result);setCopied('Copied')}
        catch{setCopied('Select the result above to copy it.')}
      }}>Copy result</button>}
      {!busy && (low!==null||high!==null) && <button type="button" onClick={reset}>Reset</button>}
    </div>
    {!!distance && !busy && <div className="range-summary" aria-live="polite">
      <strong>{result}</strong>
      {copied && <span>{copied}</span>}
    </div>}
    {!manual && !busy && notes.length>0 && <div className="range-correct">
      {[...new Set([notes[0],notes.at(-1)!])].map(m=>
        <button key={m} type="button" onClick={()=>{
          audio.stop('idle');setCopied('');audio.setNotes(notes.filter(v=>v!==m));
        }}>Remove {note(m)}</button>)}
    </div>}
  </section>;
}
