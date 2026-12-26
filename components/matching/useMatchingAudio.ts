'use client';
import {useEffect,useRef,useState} from 'react';
import {makeHoldTracker} from '../range/measurement';
import {hz,makeDetector} from '../tuner/pitch';
import {trackVocalAction} from '@/lib/vocal-analytics';

import {sequenceTracker} from './melody';

type Drill={notes:number[];complete:(pitches:number[],seconds:number)=>void};
const step=.82;
function piano(ctx:AudioContext,notes:readonly number[],start:number){
  notes.forEach((m,i)=>{
    const time=start+i*step;
    const gain=ctx.createGain();
    // A soft attack and fading overtones give the keys a plucked sound.
    gain.gain.setValueAtTime(0,time);
    gain.gain.linearRampToValueAtTime(.115,time+.012);
    gain.gain.exponentialRampToValueAtTime(.018,time+.55);
    gain.gain.linearRampToValueAtTime(0,time+.76);
    gain.connect(ctx.destination);
    for(const h of [1,2,3]){
      const tone=ctx.createOscillator(),partial=ctx.createGain();
      tone.frequency.value=hz(m)*h;
      partial.gain.value=1/(h*h);
      tone.connect(partial).connect(gain);
      tone.start(time);tone.stop(time+.76);
    }
  });
}
function reference(ctx:AudioContext,target:number,start:number){
  const tone=ctx.createOscillator(),gain=ctx.createGain();
  tone.frequency.value=hz(target);
  gain.gain.setValueAtTime(0,start);
  gain.gain.linearRampToValueAtTime(.095,start+.045);
  gain.gain.linearRampToValueAtTime(.065,start+.82);
  gain.gain.linearRampToValueAtTime(0,start+1);
  tone.connect(gain).connect(ctx.destination);
  tone.start(start);tone.stop(start+1);
}

type Stage='idle'|'asking'|'listen'|'sing'|'retry'|'blocked'|'device'|'playback'|'preview'|'paused';
type Session={context?:AudioContext;stream?:MediaStream;timer?:number;limit?:number;test?:boolean};
const silent={progress:0,level:0};
export function useMatchingAudio(){
  const ref=useRef<Session>({});
  const [lesson,setLesson]=useState<{id:string;key:number}|null>(null);
  const [lessonError,setLessonError]=useState('');
  const [stage,setStage]=useState<Stage>('idle');
  const [meter,setMeter]=useState(silent);
  const [pattern,setPattern]=useState<number[]|null>(null);
  const [index,setIndex]=useState(0);
  const [message,setMessage]=useState('');

  function release(){
    const s=ref.current;
    ref.current={};
    window.clearInterval(s.timer);
    window.clearTimeout(s.limit);
    s.stream?.getTracks().forEach(t=>{t.onended=null;t.stop()});
    if(s.context&&s.context.state!=='closed')void s.context.close().catch(()=>{});
  }
  function stop(next:Stage='idle',reason=''){
    release();
    if(next==='idle')setPattern(null);
    setLesson(null);setLessonError('');
    setStage(next);setMeter(silent);setMessage(reason);
  }
  useEffect(()=>{
    function leave(){if(ref.current.test)stop('paused');else if(ref.current.context)stop()}
    function visibility(){if(document.hidden)leave()}
    window.addEventListener('pagehide',leave);
    document.addEventListener('visibilitychange',visibility);
    return ()=>{
      release();
      window.removeEventListener('pagehide',leave);
      document.removeEventListener('visibilitychange',visibility);
    };
  },[]);

  // Reference examples and the test share one audio session. Never mix a
  // tutorial tone into a live answer or open the microphone for a lesson.
  async function playLesson(id:string,notes:readonly number[]){
    if(ref.current.test)return;
    const same=lesson?.id===id;
    stop();
    if(same)return;
    const s:Session={};
    ref.current=s;
    setLesson({id,key:notes[0]});
    try{
      const ctx=s.context=new AudioContext();
      await ctx.resume();
      if(ref.current!==s)return;
      const start=ctx.currentTime;
      piano(ctx,notes,start);
      let index=0;
      s.timer=window.setInterval(()=>{
        if(ref.current!==s)return;
        const i=Math.floor((ctx.currentTime-start)/step);
        if(i>=notes.length){stop();return}
        if(i>index){index=i;setLesson({id,key:notes[i]})}
      },25);
      s.limit=window.setTimeout(()=>{if(ref.current===s)stop()},(notes.length*step+1)*1000);
    }catch{
      if(ref.current===s){stop();setLessonError(id)}
    }
  }

  async function play(target:number,onAnswer?:(pitch:number,seconds:number)=>void,demoCents?:number,drill?:Drill){
    const test=!!onAnswer||!!drill, mic=test&&demoCents===undefined;
    setPattern(drill?.notes??null);
    setIndex(0);
    stop(mic?'asking':test?'listen':'preview');
    const s:Session={test};
    ref.current=s;
    const current=()=>ref.current===s;
    const unavailable=()=>{
      if(!current())return;
      if(mic)trackVocalAction('mic_error','pitch-matching-test','microphone');
      stop('device','Check your microphone connection and try again.');
    };
    let requesting=false;
    try{
      const ctx=s.context=new AudioContext();
      await ctx.resume();
      if(!current())return;
      let analyser:AnalyserNode|undefined;
      if(mic){
        trackVocalAction('mic_click','pitch-matching-test','microphone');
        if(!navigator.mediaDevices?.getUserMedia){unavailable();return}
        requesting=true;
        const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
        if(!current()){stream.getTracks().forEach(t=>t.stop());return}
        s.stream=stream;
        stream.getAudioTracks()[0].onended=unavailable;
        analyser=ctx.createAnalyser();
        analyser.fftSize=ctx.sampleRate>50000?8192:4096;
        ctx.createMediaStreamSource(stream).connect(analyser);
        await ctx.resume();
        if(!current())return;
        requesting=false;
        trackVocalAction('mic_ready','pitch-matching-test','microphone');
      }

      const start=ctx.currentTime;
      if(drill)piano(ctx,drill.notes,start);
      else reference(ctx,target,start);
      const wait=drill?drill.notes.length*step+.36:1.35;
      const timeout=drill?.notes.length===3?8:6;
      const lastTone=drill?.notes.at(-1)??target;
      const collect=sequenceTracker(drill?.notes.length??1);
      let position=0;
      setStage(test?'listen':'preview');
      const hold=makeHoldTracker();
      const buf=new Float32Array(analyser?.fftSize??4096);
      const detect=makeDetector(buf.length,hz(32.5));
      let singing=false,echo=false;
      // Independent wall clock releases resources even if audio is interrupted.
      s.limit=window.setTimeout(()=>{if(current())stop(test?'retry':'idle')},test?(wait+timeout+1.1)*1000:1800);
      s.timer=window.setInterval(()=>{
        if(!current())return;
        const elapsed=ctx.currentTime-start;
        if(!test){if(elapsed>=1)stop();return}
        if(elapsed<wait){
          if(drill)setIndex(Math.min(drill.notes.length-1,Math.floor(elapsed/step)));
          setMeter({progress:Math.min(1,elapsed/(wait-.35)),level:0});
          // A sustained reference in the guard interval must clear before scoring.
          if(analyser&&elapsed>wait-.11){
            analyser.getFloatTimeDomainData(buf);
            const p=detect(buf,ctx.sampleRate);
            echo=p!==null&&Math.abs(p-lastTone)<.18;
          }
          return;
        }
        if(!singing){setIndex(0);setStage('sing');singing=true}
        const time=elapsed-wait;
        if(time>timeout){
          stop('retry',echo?'Use headphones and wait for the cue to sing.':drill?
            'Detected '+position+' of '+drill.notes.length+'. Hold each note steady and leave a small gap between notes.':'');
          return;
        }
        let pitch:number|null=null, level=0;
        if(analyser){
          analyser.getFloatTimeDomainData(buf);
          pitch=detect(buf,ctx.sampleRate);
          if(echo){
            if(pitch===null||Math.abs(pitch-lastTone)>.25)echo=false;
            else pitch=null;
          }
          for(let i=0;i<buf.length;i+=8)level=Math.max(level,Math.abs(buf[i]));
          level=Math.min(1,level*5);
        }else if(demoCents!==undefined&&time>.55){
          pitch=target+demoCents/100;
          level=.8;
        }
        if(drill){
          const next=collect(time,pitch);
          if(next.pitches){stop();drill.complete(next.pitches,time);return}
          if(position!==next.index){position=next.index;setIndex(position)}
          setMeter({progress:(position+next.progress)/drill.notes.length,level});
          return;
        }
        const sample=hold(time,pitch);
        setMeter({progress:sample.progress,level});
        if(sample.median!==undefined){
          stop();
          onAnswer?.(sample.median,time);
        }
      },25);
    }catch(error){
      if(!current())return;
      if(!requesting){stop('playback','Check audio output and try again.');return}
      if(error instanceof Error&&error.name==='NotAllowedError'){
        trackVocalAction('mic_error','pitch-matching-test','microphone');
        stop('blocked','Allow microphone access in your browser settings, then try again.');
      }else unavailable();
    }
  }
  function singBack(notes:number[],complete:Drill['complete']){
    void play(notes[0],undefined,undefined,{notes,complete});
  }
  return {stage,pattern,index,singBack,play,stop,meter,message,lesson,lessonError,playLesson};
}
