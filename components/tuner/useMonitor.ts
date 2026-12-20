'use client';
import {track} from '../../lib/shipsite-events';
import {useState,useRef,useEffect} from 'react';
import {makeDetector,finishTrace,hz,targets,type Trace,type Sample} from './pitch';
export type Mode='idle'|'permission'|'ready'|'live'|'reference'|'loading'|'example'|'stopped'|'error';
type Capture={take:string;target:string;example:boolean;samples:Sample[]};
export function useMonitor(){
 const firstTraceReported=useRef(false);
 const [mode,setMode]=useState<Mode>('idle'),[error,setError]=useState(''),[take,setTake]=useState('1'),[target,setTarget]=useState('A4'),[traces,setTraces]=useState<Record<string,Trace>>({}),[reading,setReading]=useState<number|null>(null),[live,setLive]=useState<Sample[]>([]);
 const res=useRef<{ctx?:AudioContext;stream?:MediaStream;analyser?:AnalyserNode;source?:AudioScheduledSourceNode;timer?:ReturnType<typeof setInterval>}>({}),seq=useRef(0),captureRef=useRef<Capture|null>(null);
 function release(){seq.current++;captureRef.current=null;const r=res.current;res.current={};clearInterval(r.timer);r.stream?.getTracks().forEach(t=>{t.onended=null;t.stop()});if(r.source){r.source.onended=null;try{r.source.stop()}catch{}}if(r.ctx&&r.ctx.state!=='closed')void r.ctx.close().catch(()=>{});}
 useEffect(()=>()=>release(),[]);
 function reset(){release();setError('');setReading(null);setLive([]);setMode('idle')}
 function fail(key:string){reset();setError(key);setMode('error')}
 async function microphone(){reset();setMode('permission');const token=seq.current;try{if(!navigator.mediaDevices?.getUserMedia){fail('unavailable');return}const ctx=new AudioContext();res.current.ctx=ctx;await ctx.resume();if(seq.current!==token)return;const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});if(seq.current!==token){stream.getTracks().forEach(t=>t.stop());return}res.current.stream=stream;stream.getAudioTracks()[0].onended=()=>{if(seq.current===token)fail('detached')};const analyser=ctx.createAnalyser();analyser.fftSize=2048;ctx.createMediaStreamSource(stream).connect(analyser);res.current.analyser=analyser;setMode('ready')}catch(e){if(seq.current===token){const n=(e as Error).name;fail(n==='NotAllowedError'?'blocked':n==='NotFoundError'?'noDevice':'busy')}}}
 function stop(){
   const capture=captureRef.current;
   if(!capture)return;
   const trace=finishTrace(capture.samples,capture.target);
   reset();
   if(!trace.points.some(p=>p.m!==null)){setError('silent');setMode('error');return}
   setTraces(old=>({...old,[capture.take]:trace}));
   if(capture.take==='1'&&!traces['2'])setTake('2');
   setMode('stopped');
   if(!capture.example){track('task_complete',{tool:'phrase-monitor',source:'microphone'});if(!firstTraceReported.current){firstTraceReported.current=true;track('first_trace',{tool:'phrase-monitor'})}}
 }
 function capture(isExample=false){
   const {ctx,analyser}=res.current;if(!ctx||!analyser||captureRef.current)return;
   const current:Capture={take,target,example:isExample,samples:[]};captureRef.current=current;
   const data=new Float32Array(analyser.fftSize),detect=makeDetector(data.length),shortWindow=data.subarray(data.length-1024),detectOnset=makeDetector(shortWindow.length),start=ctx.currentTime;
   setMode(isExample?'example':'live');
   if(!isExample)track('task_start',{tool:'phrase-monitor',source:'microphone'});
   function tick(){if(!ctx||!analyser||captureRef.current!==current)return;analyser.getFloatTimeDomainData(data);const m=detect(data,ctx.sampleRate)??detectOnset(shortWindow,ctx.sampleRate),t=ctx.currentTime-start;current.samples.push({t,m});setReading(m);setLive([...current.samples])}
   tick();res.current.timer=setInterval(tick,20);
 }
 async function playExample(){reset();setMode('loading');const token=seq.current;try{const ctx=new AudioContext();res.current.ctx=ctx;await ctx.resume();const response=await fetch('/audio/vocalset-belt.wav');if(!response.ok)throw Error();const audio=await ctx.decodeAudioData(await response.arrayBuffer());if(seq.current!==token)return;const src=ctx.createBufferSource(),a=ctx.createAnalyser();a.fftSize=2048;src.buffer=audio;src.connect(a);a.connect(ctx.destination);res.current.analyser=a;res.current.source=src;src.onended=stop;src.start();capture(true)}catch{if(seq.current===token)fail('exampleError')}}
 async function reference(){reset();const token=seq.current;try{const ctx=new AudioContext();res.current.ctx=ctx;await ctx.resume();if(seq.current!==token)return;const osc=ctx.createOscillator(),g=ctx.createGain();osc.frequency.value=hz(targets[target]??69);g.gain.setValueAtTime(0,ctx.currentTime);g.gain.linearRampToValueAtTime(.12,ctx.currentTime+.03);osc.connect(g);g.connect(ctx.destination);res.current.source=osc;osc.start();setMode('reference')}catch{if(seq.current===token)fail('playError')}}
 function clear(){if(mode!=='ready'&&mode!=='stopped')reset();setTraces(t=>{const next={...t};delete next[take];return next});if(mode==='stopped'&&Object.keys(traces).length===1)setMode('idle')}
 function changeSetting(set:(value:string)=>void,value:string){if(mode==='reference')reset();set(value)}
 return {mode,error,take,target,traces,reading,live,microphone,stop,capture,reset,playExample,reference,clear,changeTake:(v:string)=>changeSetting(setTake,v),changeTarget:(v:string)=>changeSetting(setTarget,v)}
}
