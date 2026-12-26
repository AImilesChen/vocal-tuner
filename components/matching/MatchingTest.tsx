'use client';
import {SaveScore} from '../practice/SaveScore';
import {useEffect,useMemo,useState} from 'react';
import {ArrowDownRight,ArrowRight,ArrowUpRight,CircleCheck,Mic,Play,RotateCcw,ShieldCheck,SkipForward,Square,Volume2} from 'lucide-react';
import {note,targets} from '../tuner/pitch';
import {trackVocalAction} from '@/lib/vocal-analytics';
import {customNotes,deviation,inTune,presets,sequence,summary,transferKey,type Answer} from './round';
import {MatchingGuide} from './MatchingGuide';
import {useMatchingAudio} from './useMatchingAudio';
import {Feedback,Keys,Pulse,Score,signed,tint} from './Instruments';

type Round={seconds:number;range:string;notes:number[];answers:(Answer|null)[];queue:number[];demo:boolean;first?:Answer[]};
const demoOffsets=[4,-7,-24,16,-3];
const practice=(n:number)=>'/?target='+encodeURIComponent(note(n))+'#tool';

function Notes({round,status}:{round:Round;status:string}){
  const i=round.queue[0],done=i===undefined;
  return <div className="pm-list">
    <div className="pm-side-title"><h2>{done?'Your notes':'This round'}</h2>{done&&<small>In tune within ±10 cents</small>}</div>
    <ol>{round.notes.map((target,j)=>{
      const a=round.answers[j],active=i===j&&!a;
      const Icon=!a||inTune(a.cents)?CircleCheck:a.cents<0?ArrowDownRight:ArrowUpRight;
      return <li key={target} data-active={active}>
        <span className="pm-number">{j+1}</span>
        {a?<><strong>{note(target)}</strong>
          <span className="pm-label" style={{color:tint(a.cents)}}><Icon size={17}/>{inTune(a.cents)?'In tune':a.cents<0?'Flat':'Sharp'}</span>
          <span className="pm-cents">{signed(a.cents)} cents</span>
          {done&&<a href={practice(target)} target="_blank" rel="noopener" aria-label={'Practice '+note(target)+' in tuner'}><ArrowUpRight size={18}/></a>}
        </>:<span className="pm-wait">{active?status:round.queue.includes(j)?'Waiting':'Skipped'}</span>}
      </li>
    })}</ol>
  </div>
}

export function MatchingTest({title}:{title:string}){
  const [choice,choose]=useState('Mid');
  const [personal,setPersonal]=useState<number[]>([]);
  const [anchor,setAnchor]=useState<number>();
  const [notice,setNotice]=useState('');
  const [replay,setReplay]=useState<number[]>();
  const [round,setRound]=useState<Round|null>(null);
  const [mode,setMode]=useState(5);
  const audio=useMatchingAudio();
  const {stop,play,lesson,lessonError,pattern}=audio;
  const stage=pattern?'idle':audio.stage;
  const meter=pattern?{progress:0,level:0}:audio.meter;
  const message=pattern?'':audio.message;
  const presetsByName:Record<string,number[]>={...presets,Custom:personal};
  const selected=presetsByName[choice];
  const index=round?.queue[0];
  const done=!!round&&index===undefined;
  const target=round&&index!==undefined?round.notes[index]:undefined;
  const answer=round&&index!==undefined?round.answers[index]:null;
  const {missing,missed,median,worst,hits}=summary(round?.answers??[]);
  const preview=stage==='preview';
  const failure=['blocked','device','playback'].includes(stage);
  const retry=stage==='retry'||stage==='paused';
  const live=stage==='sing', demo=round?.demo;
  const answered=!!answer;
  const ready=!round;
  const firstHits=round?.first?.filter(a=>inTune(a.cents)).length;

  useEffect(()=>{
    if(location.hash==='#repeat'){
      try{
        const item=JSON.parse(sessionStorage.getItem('vt-repeat')||'null');
        sessionStorage.removeItem('vt-repeat');
        if(item&&Date.now()-item.time<120000&&['Low','Mid','High','Custom'].includes(item.range)&&
          Array.isArray(item.notes)&&[1,2,3,5].includes(item.notes.length)&&item.notes.every(n=>Number.isInteger(n)&&n>=36&&n<=84)){
          const five=item.notes.length===5;
          if(item.range==='Custom')setPersonal(five?[...item.notes].sort((a,b)=>a-b):customNotes(36,84,item.notes[0]));
          setReplay(item.notes);choose(item.range);
          setNotice('Repeat · '+item.notes.map(note).join(' → '));
          history.replaceState(history.state,'',location.pathname+(five?'#matching-test':'#pitch-exercises'));
          requestAnimationFrame(()=>document.getElementById(five?'matching-test':'pitch-exercises')?.scrollIntoView());
          return;
        }
      }catch{}
    }
    const requested=new URLSearchParams(location.search).get('target');
    if(requested&&Object.hasOwn(targets,requested)){
      const n=targets[requested];
      setPersonal(customNotes(36,84,n));choose('Custom');setAnchor(n);
      setNotice('First note · '+requested);
    }
    if(!['#my-range','#manual-range'].includes(location.hash))return;
    let notes:number[]=[];
    try{
      const raw=sessionStorage.getItem(transferKey);
      sessionStorage.removeItem(transferKey);
      const data=JSON.parse(raw??'null');
      if(location.hash==='#my-range'&&data&&Math.abs(Date.now()-data.time)<60000){
        notes=customNotes(data.range[0],data.range[1]);
      }
    }catch{/* A blocked or expired handoff falls back to the presets. */}
    if(notes.length){setPersonal(notes);setAnchor(undefined);choose('Custom');setNotice('Using your vocal range.')}
    else setNotice('Choose a preset or retest with at least five notes in C2–C6.');
    history.replaceState(null,'',location.pathname);
  },[]);

  function reset(){stop();setMode(5);setRound(null)}
  function finish(next:Round){
    setRound(next);
    if(!next.demo&&!next.first&&!next.answers.includes(null))trackVocalAction('matching_complete','pitch-matching-test','microphone');
  }
  function ask(next:Round){
    setMode(5);
    setRound(next);
    const i=next.queue[0],goal=next.notes[i];
    void play(goal,(pitch,seconds)=>{
      const answers=next.answers.slice();
      answers[i]={pitch,cents:deviation(pitch,goal)};
      setRound({...next,answers,seconds:next.seconds+seconds});
    },next.demo?demoOffsets[i]:undefined);
  }
  function start(example:boolean){
    const notes=example?[55,59,57,62,60]:replay?.length===5?replay:sequence(selected,choice==='Custom'?anchor:undefined);
    if(example)trackVocalAction('demo_start','pitch-matching-test','demo');
    ask({notes,range:choice,seconds:0,queue:[0,1,2,3,4],answers:notes.map(()=>null),demo:example});
  }
  function advance(){
    if(!round)return;
    stop();
    const next={...round,queue:round.queue.slice(1)};
    if(next.queue.length)ask(next);else finish(next);
  }
  function repeat(){
    if(!round)return;
    const queue=missing.length?missing:missed;
    if(!queue.length||demo){reset();return}
    const first=round.first??(missing.length?undefined:round.answers.filter((a):a is Answer=>!!a));
    ask({...round,first,queue,answers:round.answers.map((a,i)=>queue.includes(i)?null:a)});
  }
  const headline=failure?(stage==='blocked'?'Microphone blocked':stage==='device'?'Microphone unavailable':'Playback unavailable'):
    stage==='asking'?'Allow microphone access':stage==='paused'?'Test paused':retry?'No steady note':
    live?'Sing now':ready?preview?'Preview':'Listen, then sing':'Listen';
  const hint=message||(stage==='asking'?'Choose Allow to start matching notes.':stage==='paused'?'Replay the note when you’re ready.':
    retry?'Replay the note and hold it a little longer.':live?'Hold the note steady for half a second.':
    ready?'Hold each note steady for half a second.':'Wait for the tone to finish.');
  const intro=demo?'Demo · Sample answers, no microphone.':ready?'Hear five notes and sing each one back.':done?'Review your pitch and practice missed notes.':
    answered?'See how closely you matched the target.':failure||retry?'Try the same note again.':live?'Sing the note you just heard.':'Listen first. Wait for the cue to sing.';
  const state=demo?'Demo':stage==='blocked'?'Blocked':failure?'Error':done?missing.length?'Paused':'Complete':live?'Mic on':stage==='listen'?'Playing':'Mic off';
  const mark=done?(5-missing.length)+' of 5':index===undefined?'0 of 5':'Note '+(index+1)+' of 5';
  // Only the active exercise needs microphone meter updates.
  const guide=useMemo(()=><MatchingGuide round={round} audio={{...audio,busy:!!pattern||!!round&&!answered&&!done}}
    replay={replay} mode={mode} setMode={setMode} selected={selected} choice={choice}
    ranges={Object.keys(presetsByName).filter(n=>presetsByName[n].length)}
    choose={name=>{stop();setReplay(undefined);choose(name)}}
    start={()=>{
      if(pattern)stop();
      const tool=document.getElementById('matching-test');
      tool?.focus({preventScroll:true});
      tool?.scrollIntoView({block:'start'});
      if(!round)start(false);
    }}/>,[round,stage,lesson,lessonError,choice,personal,anchor,replay,mode,pattern,audio.stage,audio.index,pattern?audio.meter:null,audio.message]);
  return <><section tabIndex={-1} id="matching-test" className="pm" data-view={ready?'ready':done?'done':answered?'feedback':'active'}
    data-keep-practice={!!round} aria-label="Pitch matching exercise">
    <div className="pm-top">
      <div><div className="pm-title"><h1>{title}</h1><span className={failure?'warn':live||done?'on':''}>{state}</span></div>
        <p>{intro}</p></div>
      <div className="pm-progress" aria-live="polite"><span>{mark}</span><div>
        {Array.from({length:5},(_,i)=>{
          const a=round?.answers[i];
          return <i key={i} style={{background:a?tint(a.cents):index===i?'var(--flat)':undefined}}/>
        })}
      </div></div>
    </div>
    <div className="pm-body">
      <div className="pm-main" role="status" aria-atomic="true">
        {done&&round?<><Score answers={round.answers} hits={hits}/>
          <div><h2>{missing.length?'Finish your test':demo?'Demo complete':'Test complete'}</h2>
          <p>{missing.length?missing.length+' skipped · '+(5-missing.length)+' answered':<>Median absolute error <b>{median} cents</b></>}</p>
          {firstHits!==undefined&&<p>First round · {firstHits} / 5 in tune</p>}</div>
        </>:answer&&target!==undefined?<Feedback answer={answer} target={target}/>:
        <><Pulse mode={stage} progress={meter.progress} level={meter.level}/>
          <h2 style={{color:live?'var(--accent)':stage==='listen'?'var(--flat)':undefined}}>{headline}</h2><p>{hint}</p></>}
      </div>
      <div className="pm-side">
      {!round?<div className="pm-setup">
        <div className="pm-side-title"><h2>Choose your range</h2><b>{note(selected[0])} – {note(selected[4])}</b></div>
        <div className="pm-options" role="group" aria-label="Vocal range">
          {Object.keys(presetsByName).filter(n=>presetsByName[n].length).map(n=><button key={n} aria-pressed={choice===n}
            onClick={()=>{stop();setReplay(undefined);choose(n)}}>{n}</button>)}
        </div>
        <Keys notes={selected}/>
        <div className="pm-sample">
          <button onClick={()=>preview?stop():play(selected[2])}>{preview?<><Square/>Stop</>:<><Volume2/>Preview</>}</button>
          <a href="/vocal-range-test/">{personal.length?'Retest my range':'Use my vocal range'}<ArrowUpRight/></a>
        </div>
        {notice&&(replay||choice==='Custom'||!personal.length)&&<p role="status">{notice}</p>}
      </div>:<Notes round={round} status={live?'Singing':stage==='listen'?'Listening':failure||retry?'Try again':'Starting…'}/>}
      </div>
    </div>
    <div className="pm-controls">
      <div className="pm-buttons">
        {ready?<><button className="pm-primary" onClick={()=>start(false)}><Mic/>Start test</button>
          <button onClick={()=>start(true)}><Play/>Try demo</button></>
        :done&&round?<>{!demo&&!missing.length&&<SaveScore data={{...round,answers:round.answers as Answer[]}}/>}
          <button className={demo||missing.length?'pm-primary':''} onClick={repeat}><RotateCcw/>
          {demo?'Try it yourself':missing.length?'Finish skipped notes':missed.length?'Retry '+missed.length+' missed note'+(missed.length===1?'':'s'):'Try again'}</button>
          {worst>=0&&!missing.length&&<a target="_blank" rel="noopener" href={practice(round.notes[worst])}><ArrowUpRight/>Practice {note(round.notes[worst])}</a>}
          {!demo&&(missing.length>0||missed.length>0)&&<button className="pm-sub" onClick={reset}>New test</button>}</>
        :answer&&target!==undefined?<><button className="pm-primary" onClick={advance}><ArrowRight/>{round!.queue.length===1?'See results':'Next note'}</button>
          <button onClick={()=>preview?stop():play(target)}>{preview?<><Square/>Stop tone</>:<><Volume2/>Replay {note(target)}</>}</button></>
        :failure||retry?<><button className="pm-primary" onClick={()=>ask(round!)}><RotateCcw/>{failure?'Try again':'Replay note'}</button>
          {failure?<button onClick={()=>start(true)}><Play/>Try demo</button>:<button onClick={advance}><SkipForward/>Skip note</button>}
          <button className="pm-sub" onClick={reset}>End test</button></>
        :stage==='asking'?<button onClick={reset}>Cancel</button>
        :<><button onClick={()=>live?stop('paused'):ask(round!)}>{live?<><Square/>Stop</>:<><RotateCcw/>Replay note</>}</button>
          <button onClick={()=>live?ask(round!):reset()}>{live?<><RotateCcw/>Replay note</>:<><Square/>End test</>}</button></>}
      </div>
      <p>{stage==='playback'&&(ready||answered)?message:done&&round&&worst>=0&&!missing.length&&missed.length?
        'Try '+note(round.notes[worst])+' again, '+(round.answers[worst]!.cents<0?'a little higher.':'a little lower.'):
        <><ShieldCheck size={16}/>Audio stays on your device.</>}</p>
      {done&&round?.answers.some(Boolean)&&<a className="pm-details" href="#pitch-accuracy" onClick={()=>{stop();setMode(5)}}>Review pitch by note ↓</a>}
    </div>
  </section>
  {guide}
  </>;
}
