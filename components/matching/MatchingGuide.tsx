import {memo,useState} from 'react';
import {ArrowDownRight,ArrowUpRight,CircleCheck,Crosshair,Headphones,Mic,Play,Square,Volume2} from 'lucide-react';
import {hz,note} from '../tuner/pitch';
import {summary,inTune} from './round';
import {Gauge,Pulse,Score,signed,tint} from './Instruments';
import {chartLimit,exampleRound,examples,exercises,rankedNotes,type GuideRound} from './guideData';
import type {useMatchingAudio} from './useMatchingAudio';

type Audio=Pick<ReturnType<typeof useMatchingAudio>,'lesson'|'lessonError'|'playLesson'>&{busy:boolean};
type Props={round:GuideRound|null;audio:Audio;start:()=>void};
const frequency=(n:number)=>+hz(n).toFixed(1)+' Hz';
const result=(d:number)=>inTune(d)?'In tune':d<0?'Flat':'Sharp';
const tuner=(n:number)=>'/?target='+encodeURIComponent(note(n))+'#tool';

function Practice({n,primary=false,full=false}:{n:number;primary?:boolean;full?:boolean}){
  return <a className={primary?'mg-primary':''} href={tuner(n)} target="_blank" rel="noopener">
    <ArrowUpRight/>Practice {note(n)}{full?' in the tuner':''}
  </a>
}

function Listen({audio,id,notes}:{audio:Audio;id:string;notes:number[]}){
  const active=audio.lesson?.id===id, target=id==='reference';
  const Icon=active?Square:target?Volume2:Play;
  return <><button type="button" className={target?'':'mg-primary'} disabled={audio.busy}
    aria-label={(active?'Stop ':'Play ')+notes.map(note).join(' ')+(target?' target':' exercise')}
    onClick={()=>audio.playLesson(id,notes)}><Icon/>{active?'Stop':target?'Play '+note(notes[0]):'Play'}</button>
    {audio.lessonError===id&&<small role="alert">Check audio output and try again.</small>}</>
}

const Steps=memo(function Steps(){
  return <ol className="mg-steps">
    <li><Pulse mode="listen" progress={.42} level={0}/>
      <div><h3>Listen to the note</h3><p>Let the reference tone finish. If you need another listen, select Replay note.</p></div></li>
    <li><Pulse mode="sing" progress={.67} level={.95}/>
      <div><h3>Sing it back</h3><p>Wait for “Sing now,” then sing a steady “ah” for half a second. Keep it relaxed.</p></div></li>
    <li><div className="mg-dial"><Gauge d={-24}/><b>−24 cents</b></div>
      <div><h3>Check your pitch</h3><p>Blue means flat, green is in tune and gold means sharp. Retry missed notes after you finish all five.</p></div></li>
  </ol>
});

function Accuracy({data,sample,audio}:{data:GuideRound;sample:boolean;audio:Audio}){
  const [picked,pick]=useState<{answers:GuideRound['answers'];i:number}|null>(null);
  const rows=sample?examples:data.answers;
  const current=data.queue[0];
  const chosen=picked?.answers===rows?picked.i:sample?0:rows[current]?current:rankedNotes(rows)[0];
  const answer=rows[chosen]!;
  const d=answer.cents, target=sample?57:data.notes[chosen];
  const label=sample?'Example':data.demo?'Demo target':'Target';
  const marker=Math.max(0,Math.min(100,d+50));
  const limit=Math.abs(d)>50;
  return <section id="pitch-accuracy"><div className="mg-width">
    <h2>How accurate is my singing pitch?</h2>
    <p>One semitone is 100 cents. This test counts a note within 10 cents of the target as in tune.</p>
    <div className="mg-scale mg-panel">
      <div className="mg-toolbar">
        <span><Crosshair/>{label} <b>{note(target)} · {frequency(target)}</b></span>
        <Listen audio={audio} id="reference" notes={[target]}/>
      </div>
      <div className="mg-ruler" role="img" aria-label={note(target)+', '+signed(d)+' cents, '+result(d)}>
        <div className="mg-stripes"><i/><i/><i/></div>
        <div className="mg-ticks" aria-hidden="true">
          {Array.from({length:101},(_,i)=><i key={i} style={{background:tint(i-50)}}>
            {i%10===0&&<b>{signed(i-50)}</b>}</i>)}
        </div>
        <div className="mg-needle" style={{left:marker+'%',color:tint(d)}}/>
        <b className="mg-value" style={{background:tint(d),left:'clamp(46px, '+marker+'%, 100% - 46px)'}}>{signed(d)} cents</b>
      </div>
      <div className="mg-legend"><span><ArrowDownRight/>Flat</span><span><CircleCheck/>In tune</span><span><ArrowUpRight/>Sharp</span></div>
    </div>
    {audio.busy&&<small>Playback is paused during the test. Finish the note to hear the examples.</small>}
    <div className="mg-detail">
      <div className="mg-table" role="group" aria-label="Select a pitch to inspect">
        <div><span>{sample?'You sing':'Target'}</span><span>Difference</span><span>Result</span></div>
        {rows.map((a,i)=>{
          if(!a)return null;
          const Icon=inTune(a.cents)?CircleCheck:a.cents<0?ArrowDownRight:ArrowUpRight;
          return <button key={i} type="button" aria-pressed={i===chosen} onClick={()=>{
            if(audio.lesson?.id==='reference')audio.playLesson('reference',[target]);
            pick({answers:rows,i});
          }}><b>{sample?hz(a.pitch).toFixed(1)+' Hz':note(data.notes[i])}</b><span>{signed(a.cents)} cents</span>
            <span style={{color:tint(a.cents)}}><Icon/>{result(a.cents)}</span></button>
        })}
      </div>
      <div className="mg-readout" aria-live="polite">
        <h3>{sample?'Why is '+frequency(answer.pitch)+' '+result(d).toLowerCase()+'?':note(target)+' · '+result(d)}</h3>
        <p>{note(target)} is {frequency(target)}. {sample?'Singing at ':data.demo?'The demo pitch of ':'Your pitch of '}{frequency(answer.pitch)} is {d===0?'on target':Math.abs(d)+' cents '+(d<0?'below':'above')+' the target'}.
          {' '}{inTune(d)?'Try matching it twice in a row.':Math.abs(Math.abs(d)-1200)<=10?'Check the octave number before you try again.':'Listen again and aim '+(Math.abs(d)<50?'a little ':'')+(d<0?'higher.':'lower.')}
          {limit&&' The pointer stops at ±50 cents.'}</p>
        <Practice n={target} full/>
      </div>
    </div>
  </div></section>
}

function Analysis({data,sample}:{data:GuideRound;sample:boolean}){
  const {answers,notes}=data;
  const {median,missing,hits,missed}=summary(answers);
  const [worst,next]=rankedNotes(answers);
  const limit=chartLimit(answers);
  const pos=(d:number)=>50+50*d/limit+'%';
  const title=sample?'Example round':data.demo?'Demo round':missing.length?'Your round so far':'Your round';
  function advice(i:number){
    const a=answers[i]!;
    const direction=a.cents<0?'higher':'lower';
    const how=Math.abs(a.cents)<50?'a little ':'';
    if(i!==worst)return 'Then try '+note(notes[i])+' '+how+direction+'.';
    const gap=Math.abs(a.cents);
    const advice=Math.abs(gap-1200)<=10?'Check the octave before you try again.':'Aim '+how+direction+' on your next try.';
    return note(notes[i])+' was '+gap+' cents '+result(a.cents).toLowerCase()+'. '+advice;
  }
  return <section id="pitch-analysis"><div className="mg-width">
    <h2>Can I sing in tune?</h2>
    <p>Read your five results together to spot the notes that need another try.</p>
    <div className="mg-analysis">
      <div className="mg-summary">
        <Score answers={answers} hits={hits}/>
        <div><h3>{title}</h3><p>Median absolute error</p><b>{median} cents</b>
          {missing.length>0&&<small>{5-missing.length} of 5 answered</small>}</div>
      </div>
      <div className="mg-chart mg-panel">
        <div><strong>Pitch by note</strong><small>In tune · ±10 cents</small></div>
        <div className="mg-plot">
          <div className="mg-grid" aria-hidden="true">
            <div style={{left:pos(-10),right:pos(-10)}}/>
            {(limit<=50?[-limit,-10,0,10,limit]:[-limit,0,limit]).map(d=><i key={d} data-zero={d===0} style={{left:pos(d)}}><b>{signed(d)}</b></i>)}
          </div>
          {answers.map((a,i)=><div className="mg-row" key={i}>
            <b>{a?note(notes[i]):'#'+(i+1)}</b>
            <div>{a&&<i style={{background:tint(a.cents),left:pos(Math.min(0,a.cents)),right:pos(-Math.max(0,a.cents))}}>
              <span style={{left:a.cents<0?'0%':'100%'}}/></i>}</div>
            <strong style={{color:a?tint(a.cents):undefined}}>{a?signed(a.cents):'—'}</strong>
          </div>)}
        </div>
        <p>Cents from target</p>
      </div>
      <div className="mg-advice"><h3>{missed.length?'Which note should I practice first?':missing.length?'Keep going':'All five notes matched'}</h3>
        <p>{missed.length?advice(worst)+(missed.length>1?' '+advice(next):''):missing.length?'Every note you’ve answered is within 10 cents. Finish the remaining notes to see your full score.':'Try another range or repeat the round to check your consistency.'}</p>
        <div><Practice n={notes[worst]} primary/>{missed.length>1&&<Practice n={notes[next]}/>}</div>
      </div>
    </div>
  </div></section>
}
const naturals=[48,50,52,53,55,57,59,60,62,64,65];
function Exercises({audio}:{audio:Audio}){
  return <section id="pitch-exercises"><div className="mg-width">
    <h2>Pitch matching exercises</h2>
    <p>Listen once, then sing the notes in order. Use the tuner to check one note at a time.</p>
    {audio.busy&&<small>Finish the current test note before playing an exercise.</small>}
    <div className="mg-drills">
      {exercises.map(({name,notes,copy})=><article className="mg-panel" key={name}>
        <div><h3>{name}</h3><b>{notes.map(note).join(' → ')}</b></div>
        <p>{copy}</p>
        <div className="mg-keyboard" aria-hidden="true">
          {naturals.map((n,i)=><div key={n} data-lit={notes.includes(n)} data-playing={audio.lesson?.id===name&&audio.lesson.key===n}>
            {naturals[i+1]===n+2&&<i/>}{(notes.includes(n)||n%12===0)&&<span>{note(n)}</span>}
          </div>)}
        </div>
        <div><Listen audio={audio} notes={notes} id={name}/><Practice n={notes[0]}/></div>
      </article>)}
    </div>
    <div className="mg-footer"><span>Too high or too low? Find a range that suits your voice.</span>
      <a href="/vocal-range-test/"><ArrowUpRight/>Take the vocal range test</a></div>
  </div></section>
}

export function MatchingGuide({round,audio,start}:Props){
  const measured=round?.answers.some(Boolean)?round:null;
  const data=measured??exampleRound;
  return <div className="matching-guide">
    <section id="how-to"><div className="mg-width">
      <h2>How to take the pitch matching test</h2>
      <p>Pick a comfortable range and allow microphone access. You’ll hear five notes, one at a time.</p>
      <Steps/>
      <div className="mg-footer">
        <span><Headphones/>Use headphones if your mic picks up the reference tone.</span>
        <a href="/vocal-range-test/"><ArrowUpRight/>Find my vocal range</a>
        <button className="mg-primary" type="button" onClick={start}><Mic/>{round?'Back to test':'Start test'}</button>
      </div>
    </div></section>
    <Accuracy key={measured?'round':'sample'} data={data} sample={!measured} audio={audio}/>
    <Analysis data={data} sample={!measured}/>
    <Exercises audio={audio}/>
  </div>
}
