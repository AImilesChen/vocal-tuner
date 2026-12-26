import {SaveScore} from '../practice/SaveScore';
import {Fragment} from 'react';
import {ArrowDownRight,ArrowRight,ArrowUpRight,AudioLines,ChartNoAxesColumn,Check,ChevronLeft,CircleCheck,Mic,Play,RotateCcw,ShieldCheck,Square,Volume2} from 'lucide-react';
import {note} from '../tuner/pitch';
import {inTune,summary,type Answer} from './round';
import {Pulse,Score,signed,tint} from './Instruments';
import {drillNotes,intervalErrors,keyboard} from './melody';
import {exercises} from './guideData';
import type {useMatchingAudio} from './useMatchingAudio';

export type Audio=ReturnType<typeof useMatchingAudio>&{busy:boolean};
export type Attempt={range:string;seconds:number;notes:number[];answers:Answer[]};
export type RangeProps={replay?:number[];selected:number[];choice:string;ranges:string[];choose:(value:string)=>void};
type ExerciseProps=RangeProps&{
  audio:Audio;result?:Attempt;run:(notes:number[])=>void;close:()=>void;review:()=>void;
};

export function jump(id:string){
  requestAnimationFrame(()=>{
    const el=document.getElementById(id);
    el?.focus({preventScroll:true});
    el?.scrollIntoView({block:'start',behavior:'instant'});
  });
}

function Sequence({notes}:{notes:number[]}){
  return <>{notes.map((n,i)=><Fragment key={n}>{i>0&&<ArrowRight/>}{note(n)}</Fragment>)}</>;
}

export function Piano({notes,active,answers}:{notes:number[];active?:number;answers?:Answer[]}){
  const keys=keyboard(notes);
  function key(n:number,black=false){
    const i=notes.indexOf(n),playing=n===active,answer=answers?.[i];
    return <div key={n} className={black?'ml-black':'ml-white'} data-lit={i>=0} data-playing={playing}
      style={answer?{background:tint(answer.cents)}:undefined}>
      {i>=0||!black&&n%12===0?note(n):''}
      {!black&&keys.includes(n+2)&&key(n+1,true)}
    </div>;
  }
  return <div className="ml-piano" data-active={active!==undefined} aria-hidden="true">{keys.map(n=>key(n))}</div>;
}

function Listen({audio,notes,id}:{audio:Audio;notes:number[];id:string}){
  const on=audio.lesson?.id===id, Icon=on?Square:notes.length===1&&id.startsWith('key')?Volume2:Play;
  return <button type="button" disabled={audio.busy} onClick={()=>audio.playLesson(id,notes)}
    aria-label={(on?'Stop ':'Play ')+notes.map(note).join(' ')+' exercise'}>
    <Icon/>{!id.startsWith('key')&&(on?'Stop':'Listen')}</button>;
}

function Picker({replay,choice,ranges,choose,selected,audio,run}:ExerciseProps){
  return <>
    <div className="ml-heading">
      <div><h2>Pitch matching exercises</h2><p>Listen first, then sing the notes back in order.</p></div>
      <div className="ml-range"><span>Vocal range</span><div className="ml-tabs" role="group" aria-label="Exercise range">
        {ranges.map(r=><button key={r} disabled={audio.busy} aria-pressed={choice===r} onClick={()=>choose(r)}>{r}</button>)}
      </div></div>
    </div>
    {audio.busy&&<p role="status">Finish your current test note before starting an exercise.</p>}
    <div className="mg-drills">{exercises.map(({name,copy},i)=>{
      const notes=replay?.length===i+1?replay:drillNotes(selected,choice==='Custom',i+1);
      return <article key={name} className="mg-panel">
        <div className="ml-line"><h3>{name}</h3><b><Sequence notes={notes}/></b></div>
        <p>{copy}</p>
        <Piano notes={notes} active={audio.lesson?.id===name?audio.lesson.key:undefined}/>
        <div className="ml-actions"><Listen audio={audio} notes={notes} id={name}/>
          <button className="mg-primary" disabled={audio.busy} onClick={()=>run(notes)}
            aria-label={'Sing back '+notes.map(note).join(' ')}><Mic/>Sing back</button></div>
      </article>;
    })}</div>
    <div className="mg-footer"><span><AudioLines/>Need a more comfortable starting note?</span>
      <a href="/vocal-range-test/"><ArrowUpRight/>Take the vocal range test</a></div>
  </>;
}

function Live({audio,close,run}:ExerciseProps){
  const {pattern:notes,stage,index,message,meter}=audio;
  if(!notes)return null;
  const sing=stage==='sing',listen=stage==='listen',asking=stage==='asking';
  const title=sing?'Sing now':listen?'Listen':asking?'Allow microphone access':stage==='blocked'?'Microphone blocked':
    stage==='device'?'Microphone unavailable':stage==='paused'?'Practice paused':stage==='playback'?'Playback unavailable':'Try again';
  const label=['Single-note','Two-note','Three-note'][notes.length-1];
  return <>
    <div className="ml-heading"><div><h2>{label} challenge</h2>
      <p>{notes.length===1?'Sing one steady note.':'Sing the notes in order. Hold each one briefly.'}</p></div>
      {(listen||sing)&&<span className="ml-mic">Mic on</span>}
    </div>
    <div className="ml-live">
      <div className="ml-steps">{notes.map((n,i)=><Fragment key={n}>{i>0&&<ArrowRight/>}
        <b data-current={(sing||listen)&&i===index} data-done={sing&&i<index}>
          {sing&&i<index?<Check/>:(sing||listen)&&i===index?<AudioLines/>:null}{note(n)}</b>
      </Fragment>)}</div>
      <Piano notes={notes} active={listen||sing?notes[index]:undefined}/>
      <div role="status"><h3>{title}</h3>
        <p>{message||(listen?'Wait for “Sing now.”':sing?'Note '+(index+1)+' of '+notes.length:asking?
          'Choose Allow to start.':'Replay when you’re ready.')}</p></div>
      <div className="ml-wave"><Pulse mode={stage} progress={meter.progress} level={meter.level}/></div>
    </div>
    <div className="ml-actions"><button onClick={close}><Square/>{asking?'Cancel':sing||listen?'Stop':'Back'}</button>
      {!asking&&<button onClick={()=>run(notes)}><RotateCcw/>{sing||listen?'Replay sequence':'Try again'}</button>}</div>
    <small className="ml-link"><ShieldCheck/>Audio stays on your device.</small>
  </>;
}

export function Summary({result,compact=false}:{result:Attempt;compact?:boolean}){
  const {notes,answers}=result;
  const {median,hits}=summary(answers);
  return <div className="mg-summary"><Score answers={answers} hits={hits}/><div>
    <h3>{compact?exercises[notes.length-1].name:<Sequence notes={notes}/>}</h3>
    <p>Median absolute error</p><b>{median} cents</b></div></div>;
}

export function advice({notes,answers}:Attempt){
  const {missed,worst}=summary(answers);
  const d=answers[worst].cents;
  if(!missed.length)return 'Every note was in tune. Try again to check your consistency.';
  if(Math.abs(Math.abs(d)-1200)<=10)return 'Check the octave before you try again.';
  const higher=d<0?'higher':'lower';
  if(notes.length>1&&missed.length===notes.length&&intervalErrors(answers).every(inTune))
    return 'Your intervals were accurate. Start '+(Math.abs(d)<50?'a little ':'')+higher+' and repeat the pattern.';
  return note(notes[worst])+' was '+(d<0?'flat':'sharp')+'. Try singing it '+(Math.abs(d)<50?'a little ':'')+higher+'.';
}
function Results({audio,close,review,run,result}:{result:Attempt}&ExerciseProps){
  const {notes,answers}=result;
  const worst=summary(answers).worst;
  const target=note(notes[worst]);
  return <>
    <div className="ml-heading"><div><h2>{['Single-note','Two-note','Three-note'][notes.length-1]} results</h2>
      <p>{advice(result)}</p></div>
      <button onClick={close}><ChevronLeft/>All exercises</button></div>
    <div className="ml-result"><Summary result={result}/>
      <div className="ml-breakdown">
        <Piano notes={notes} answers={answers}/>
        {answers.map(({cents},i)=>{
          const Icon=inTune(cents)?CircleCheck:cents<0?ArrowDownRight:ArrowUpRight;
          return <div className="ml-row" key={i} style={{color:tint(cents)}}><b>{note(notes[i])}</b>
            <span><Icon/>{inTune(cents)?'In tune':cents<0?'Flat':'Sharp'}</span><strong>{signed(cents)} cents</strong>
            <Listen audio={audio} notes={[notes[i]]} id={'key'+i}/></div>;
        })}
      </div>
    </div>
    <div className="ml-actions"><SaveScore data={result} disabled={audio.busy}/><button disabled={audio.busy} onClick={()=>run(notes)}><RotateCcw/>Try again</button>
      <button disabled={audio.busy} onClick={review}><ChartNoAxesColumn/>View analysis</button></div>
    <a className="ml-link" href={'/?target='+encodeURIComponent(target)+'#tool'} target="_blank" rel="noopener"><ArrowUpRight/>Practice {target} in the tuner</a>
  </>;
}

export function Exercises(props:ExerciseProps){
  const {audio,result}=props;
  const state=audio.pattern?'live':result?'result':'pick';
  return <section id="pitch-exercises" tabIndex={-1} className="ml" data-state={state}><div className="mg-width">
    {audio.pattern?<Live {...props}/>:result?<Results {...props} result={result}/>:<Picker {...props}/>}
    {audio.lessonError&&audio.lessonError!=='reference'&&<p role="alert">Check audio output and try again.</p>}
  </div></section>;
}
