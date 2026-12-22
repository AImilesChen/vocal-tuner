'use client';
import {useRef,useState} from 'react';
import {CheckCircle2,ChevronDown,Circle,Mic,MicOff,Pause,Play,Settings,Square,Trash2,Undo2,Volume2,X} from 'lucide-react';
import {SavePractice} from '../practice/SavePractice';
import {useMonitor} from './useMonitor';
import {Plot,type Line} from './Plot';
import {Dial} from './Dial';
import {ending,finishTrace,targets} from './pitch';
import type {UiStrings} from '@/lib/ui-strings';

export function Monitor({t,title,intro}:{t:UiStrings;title:string;intro?:string}){
  const m=useMonitor();
  const {mode,reading,target,take,traces}=m;
  const dialog=useRef<HTMLDialogElement>(null);
  const [panel,setPanel]=useState<'settings'|'retake'>('settings');
  const show=(next:typeof panel)=>{
    setPanel(next);
    dialog.current?.showModal();
  };
  const close=()=>dialog.current?.close();
  const active=mode==='live'||mode==='example', ready=mode==='ready', ref=mode==='reference';
  const loading=mode==='permission'||mode==='loading', busy=active||loading;
  const demo=mode==='example'||mode==='demoEnd'||mode==='loading';
  const entries=Object.entries(traces);
  const two=entries.length===2;
  const next=entries.length===1?(traces['1']?'2':'1'):take;
  const selected=traces[take]?take:entries[0]?.[0];
  const results=!!selected&&!demo&&!ready&&!busy&&!ref&&mode!=='error';
  const current=active||ready?finishTrace(m.live,target).points:[];
  const lines:Line[]=demo||ready?[]:entries.filter(([k])=>!active||k!==take).map(([key,v])=>({key,points:v.points,stopped:true}));
  if(active||ready)lines.push({key:ready?'preview':demo?'demo':take,points:current,stopped:false});
  if(m.demo)lines.push({key:'demo',points:m.demo.points,stopped:false});

  const latest=m.demo??(results?traces[selected]:undefined);
  const pitch=latest?ending(latest.points):reading;
  const comparedTo=latest?.target??target;
  const tone=target==='nearest'?'A4':target;
  const status=mode==='error'?'Mic off':mode==='permission'?'Connecting…':
    ready?t.listen:ref?'Playing '+tone:mode==='loading'?'Loading demo…':mode==='example'?t.demo:
    mode==='demoEnd'?'Demo complete':mode==='live'?'Recording take '+take:
    two?'Compare takes':selected?'Take '+selected+' complete':'Mic off';
  const hint=mode==='error'?t[m.error as keyof UiStrings]:mode==='permission'?t.permission:
    mode==='live'&&reading===null?t.silence:ref?t.refState:mode==='example'?t.exampleRun:
    mode==='demoEnd'?t.demoEnd:mode==='idle'&&!selected?'Audio stays on your device.':'';
  function start(recordTo?:string){close();void m.microphone(recordTo)}
  const canSet=!busy&&!demo;
  const preview=<button type="button" data-reference aria-pressed={ref} onClick={()=>{close();if(ref)m.reset();else void m.reference()}}>
    {ref?<Pause/>:<Volume2/>}{ref?t.pause:t.play+' '+tone}
  </button>;
  const sample=<button type="button" onClick={()=>{close();void m.playExample()}}><Play/>{demo?t.replay:'Try demo'}</button>;
  const choices=<><option value="nearest">Free singing</option>
    {Object.keys(targets).map(n=><option key={n} value={n}>{n}</option>)}</>;

  return <section id="tool" className="monitor" aria-label={t.monitor} data-tool="phrase-monitor"
    data-keep-practice={Boolean(entries.length||m.undo||active||ready||loading||target!=='nearest')}
    data-capability="phrase-monitor" data-operation="phrase-monitor"
    data-task-reason={m.error==='noDevice'?'no_device':m.error||undefined}
    data-state={mode==='live'?'working':results?'success':mode==='error'?'error':'idle'}>
    <div className="vt-head">
      <div className="vt-introduction"><div className="vt-title">
        <h1>{title}</h1>
        <span role="status" className={'vt-status'+(results||active||ready?' on':'')}>
          {results?<CheckCircle2/>:<Circle fill="currentColor"/>}{status}
        </span>
      </div>{intro&&<p className="vt-intro">{intro}</p>}</div>
      <div className="vt-options">
        <div className="vt-mode" role="group" aria-label="Practice mode">
          <button type="button" aria-pressed={target==='nearest'} disabled={!canSet} onClick={()=>m.changeTarget('nearest')}>Free singing</button>
          <label className={target!=='nearest'?'chosen':''}>
            {target==='nearest'?t.target:'Target · '+target}
            <select name="target" aria-label={t.target} data-tool-input="target" value={target} disabled={!canSet}
              onChange={e=>m.changeTarget(e.target.value)}>{choices}</select>
          </label>
        </div>
        <button type="button" aria-label="Settings" className="vt-settings" onClick={()=>show('settings')}><Settings/></button>
      </div>
    </div>
    <div className="vt-instrument">
      <div className="vt-meter">
        <Dial pitch={pitch} target={comparedTo}
          caption={results&&(two||comparedTo!==target)?'Take '+selected+' ending'+(comparedTo!=='nearest'?' vs '+comparedTo:''):undefined}/>
      </div>
      <div className="vt-chart">
        {results&&<div className="vt-legend">
          {entries.map(([key])=><button type="button" key={key} data-result={key}
            aria-pressed={key===selected} onClick={()=>m.changeTake(key)}>Take {key}</button>)}
        </div>}
        <Plot lines={lines} label={t.pitchTime} target={targets[comparedTo]} idle={!selected&&!ready&&!active&&!demo}
          center={pitch===null?undefined:Math.round(pitch)}/>
      </div>
    </div>
    <div className="vt-controls">
      <div className="vt-actions">
        {loading?<button type="button" className="primary" onClick={m.reset}>{t.cancel}</button>
        :active?<button type="button" className="primary" onClick={m.stop}><Square/>{demo?t.exampleStop:t.stop}</button>
        :mode==='demoEnd'?<>
          <button type="button" className="primary" onClick={m.reset}>{t.returnPractice}</button>{sample}
        </>:ready?<>
          <button type="button" className="primary" onClick={m.reset}><MicOff/>Stop mic</button>
          <button type="button" data-tool-run onClick={()=>m.capture(false,next)}><Circle/>{two?t.replace+' '+take:t.begin}</button>
        </>:results?<>
          {two&&<SavePractice traces={traces}/>}
          {two?<button type="button" data-tool-run aria-haspopup="dialog" onClick={()=>show('retake')}><Mic/>Retake<ChevronDown/></button>
          :<button type="button" className="primary" data-tool-run onClick={()=>start(next)}><Mic/>Sing again to compare</button>}
          <button type="button" aria-label={'Clear take '+selected} title={'Clear take '+selected} onClick={()=>m.clear(selected)}><Trash2/>Clear</button>
        </>:<>
          <button type="button" className="primary" data-tool-run onClick={()=>start()}><Mic/>{mode==='error'?t.retry:t.start}</button>
          {preview}{!ref&&sample}
          {!!selected&&<button type="button" onClick={m.reset}>Back to takes</button>}
        </>}
        {m.undo&&(results||mode==='idle')&&<button type="button" aria-label={t.undo} onClick={m.restore}><Undo2/><span className={two&&results?'sr-practice':''}>{t.undo}</span></button>}
      </div>
      {hint&&<p role={mode==='error'?'alert':'status'}>{hint}</p>}
    </div>
    <dialog ref={dialog} aria-labelledby="settings-title" onClick={e=>{if(e.target===dialog.current)close()}}>
      <div className="vt-panel">
        <div><h2 id="settings-title">{panel==='retake'?'Retake':'Settings'}</h2>
          <button type="button" aria-label="Close" onClick={close}><X/></button></div>
        {panel==='retake'?<>
          <p>Choose the take to replace. Your microphone will start immediately.</p>
          {entries.map(([key])=><button key={key} type="button" onClick={()=>start(key)}><Mic/>Replace take {key}</button>)}
        </>:<>
          <label>Target note
            <select value={target} disabled={!canSet} onChange={e=>m.changeTarget(e.target.value)}>{choices}</select>
          </label>
          <label>{entries.length?'Review ending':t.recordTo}
            <select name="take" data-tool-input="take" disabled={!canSet||ready||ref} value={selected??take} onChange={e=>m.changeTake(e.target.value)}>
              {(entries.length?Object.keys(traces):['1','2']).map(key=><option key={key} value={key}>Take {key}</option>)}
            </select>
          </label>
          {results&&<>
            <button type="button" onClick={()=>start()}><Mic/>{t.start}</button>
            {!two&&<button type="button" onClick={()=>start(selected)}>Replace take {selected}</button>}
            {preview}{sample}
          </>}
          <p>{canSet?'Free singing uses the nearest note. A4 = 440 Hz.':'Stop playback or recording to change the target.'}</p>
          <p>Audio stays on your device. Leaving or reloading clears both takes.</p>
        </>}
      </div>
    </dialog>
  </section>
}
