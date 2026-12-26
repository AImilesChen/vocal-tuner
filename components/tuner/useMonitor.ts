'use client';
import {track} from '../../lib/shipsite-events';
import {trackVocalAction} from '../../lib/vocal-analytics';
import {useState,useRef,useEffect} from 'react';
import {makeDetector,finishTrace,hz,targets,type Trace,type Sample} from './pitch';

type Mode='idle'|'permission'|'ready'|'live'|'reference'|'loading'|'example'|'stopped'|'demoEnd'|'error';
type Capture={take:string;target:string;example:boolean;samples:Sample[];start:number};
type AudioSession={ctx?:AudioContext;stream?:MediaStream;source?:AudioScheduledSourceNode;timer?:ReturnType<typeof setInterval>;request?:AbortController};
type Traces=Record<string,Trace>;

export function useMonitor(){
  const firstTraceReported=useRef(false);
  const [mode,setMode]=useState<Mode>('idle'), [error,setError]=useState('');
  const [take,setTake]=useState('1'), [target,setTarget]=useState('nearest');
  useEffect(()=>{
    const requested=new URLSearchParams(location.search).get('target');
    if(requested && Object.hasOwn(targets,requested))setTarget(requested);
  },[]);
  const [traces,setTraces]=useState<Traces>({}), [undo,setUndo]=useState<{traces:Traces;take:string}|null>(null);
  const [reading,setReading]=useState<number|null>(null), [live,setLive]=useState<Sample[]>([]);
  const [demo,setDemo]=useState<Trace|null>(null);
  const res=useRef<AudioSession>({}), captureRef=useRef<Capture|null>(null);

  function release(){
    captureRef.current=null;
    const r=res.current;
    res.current={};
    clearInterval(r.timer);
    r.request?.abort();
    r.stream?.getTracks().forEach(t=>{t.onended=null;t.stop()});
    if(r.source){r.source.onended=null;try{r.source.stop()}catch{}}
    if(r.ctx&&r.ctx.state!=='closed')void r.ctx.close().catch(()=>{});
  }
  useEffect(()=>{
    const leave=()=>{release();setMode('idle');setError('');setReading(null);setLive([]);setDemo(null)};
    const onHidden=()=>{if(document.hidden)leave()};
    window.addEventListener('pagehide',leave);
    document.addEventListener('visibilitychange',onHidden);
    return ()=>{
      window.removeEventListener('pagehide',leave);
      document.removeEventListener('visibilitychange',onHidden);
      release();
    };
  },[]);
  function reset(){
    release();setError('');setReading(null);setLive([]);setDemo(null);
    setMode(Object.keys(traces).length?'stopped':'idle');
  }
  function fail(key:string){reset();setError(key);setMode('error')}
  function session(){
    const r:AudioSession={ctx:new AudioContext()};
    res.current=r;
    return r;
  }
  // Preview pitch without accumulating samples until the singer starts a take.
  function observe(r:AudioSession,analyser:AnalyserNode){
    analyser.fftSize=2048;
    const data=new Float32Array(analyser.fftSize), short=data.subarray(1024);
    const detect=makeDetector(data.length), onset=makeDetector(short.length);
    // A bounded, temporary history lets the mic preview scroll without saving a take.
    const preview:Sample[]=[];
    let lastPaint=0;
    let detected=false;
    r.timer=setInterval(()=>{
      if(res.current!==r||!r.ctx)return;
      analyser.getFloatTimeDomainData(data);
      const m=detect(data,r.ctx.sampleRate)??onset(short,r.ctx.sampleRate);
      if(r.stream && m!==null && !detected){
        detected=true;
        trackVocalAction('pitch_detected','phrase-monitor','microphone');
      }
      const current=captureRef.current, now=r.ctx.currentTime;
      if(current)current.samples.push({t:now-current.start,m});
      if(now-lastPaint<0.05)return;
      lastPaint=now;
      setReading(m);
      if(current)setLive(current.samples.slice());
      else{
        preview.push({t:now,m});
        while(preview.length && now-preview[0].t>4)preview.shift();
        setLive(preview.slice());
      }
    },20);
  }
  // A plain start previews only. A repeat or explicit retake captures directly.
  async function microphone(recordTo?:string){
    trackVocalAction('mic_click','phrase-monitor','microphone');
    reset();setMode('permission');
    let r:AudioSession|undefined;
    try{
      if(!navigator.mediaDevices?.getUserMedia){
        trackVocalAction('mic_error','phrase-monitor','microphone');
        fail('unavailable');return;
      }
      r=session();
      const ctx=r.ctx!;
      await ctx.resume();
      if(res.current!==r)return;
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
      if(res.current!==r){stream.getTracks().forEach(t=>t.stop());return}
      r.stream=stream;
      stream.getAudioTracks()[0].onended=()=>{if(res.current===r)fail('detached')};
      const analyser=ctx.createAnalyser();
      ctx.createMediaStreamSource(stream).connect(analyser);
      observe(r,analyser);
      trackVocalAction('mic_ready','phrase-monitor','microphone');
      if(recordTo)capture(false,recordTo);
      else setMode('ready');
    }catch(e){
      if(r&&res.current!==r)return;
      trackVocalAction('mic_error','phrase-monitor','microphone');
      const n=(e as Error).name;
      fail(n==='NotAllowedError'?'blocked':n==='NotFoundError'?'noDevice':'busy');
    }
  }
  function capture(example=false,destination=take){
    const ctx=res.current.ctx;
    if(!ctx||captureRef.current)return;
    setLive([]);
    if(!example)setTake(destination);
    captureRef.current={take:destination,target,example,samples:[],start:ctx.currentTime};
    setMode(example?'example':'live');
    if(!example)track('task_start',{tool:'phrase-monitor',source:'microphone'});
  }
  function stop(){
    const current=captureRef.current;
    if(!current)return;
    const trace=finishTrace(current.samples,current.target);
    reset();
    if(current.example){
      if(trace.points.length){setDemo(trace);setMode('demoEnd')}
      return;
    }
    if(!trace.points.length){setError('silent');setMode('error');return}
    const previous=traces[current.take]?current.take:Object.keys(traces)[0];
    setUndo(previous?{traces,take:previous}:null);
    const next={...traces,[current.take]:trace};
    setTraces(next);
    setTake(current.take);
    setMode('stopped');
    track('task_complete',{tool:'phrase-monitor',source:'microphone'});
    if(Object.keys(next).length > 1 && Object.keys(traces).length < 2){
      trackVocalAction('compare_complete','phrase-monitor','microphone');
    }
    if(!firstTraceReported.current){
      firstTraceReported.current=true;
      track('first_trace',{tool:'phrase-monitor'});
    }
  }
  async function playExample(){
    reset();setMode('loading');
    let r:AudioSession|undefined;
    try{
      r=session();
      const ctx=r.ctx!;
      r.request=new AbortController();
      await ctx.resume();
      if(res.current!==r)return;
      const response=await fetch('/audio/vocalset-belt.wav',{signal:r.request.signal});
      if(!response.ok)throw Error();
      const audio=await ctx.decodeAudioData(await response.arrayBuffer());
      if(res.current!==r)return;
      const src=ctx.createBufferSource(),analyser=ctx.createAnalyser();
      src.buffer=audio;src.connect(analyser);analyser.connect(ctx.destination);
      r.source=src;src.onended=stop;
      observe(r,analyser);src.start();capture(true);
      trackVocalAction('demo_start','phrase-monitor','demo');
    }catch{if(!r||res.current===r)fail('exampleError')}
  }
  async function reference(){
    reset();
    let r:AudioSession|undefined;
    try{
      r=session();
      const ctx=r.ctx!;
      await ctx.resume();
      if(res.current!==r)return;
      const osc=ctx.createOscillator(),gain=ctx.createGain();
      osc.frequency.value=hz(targets[target]??69);
      gain.gain.setValueAtTime(0,ctx.currentTime);
      gain.gain.linearRampToValueAtTime(.12,ctx.currentTime+.03);
      osc.connect(gain);gain.connect(ctx.destination);
      r.source=osc;osc.start();setMode('reference');
    }catch{if(!r||res.current===r)fail('playError')}
  }
  function clear(key:string){
    if(!traces[key])return;
    setUndo({traces,take:key});
    const next={...traces};delete next[key];setTraces(next);
    setTake(Object.keys(next)[0]??'1');
    setMode(Object.keys(next).length?'stopped':'idle');
  }
  function restore(){
    if(!undo)return;
    setTraces(undo.traces);setTake(undo.take);setUndo(null);setMode('stopped');
  }
  function changeTarget(value:string){if(mode==='reference')reset();setTarget(value)}
  return {mode,error,take,target,traces,reading,live,demo,undo,microphone,stop,capture,reset,
    playExample,reference,clear,restore,changeTake:setTake,changeTarget};
}
