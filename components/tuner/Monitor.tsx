'use client';
import {useMonitor} from './useMonitor';
import {Plot,type Line} from './Plot';
import {note,cents,finishTrace,ending,hz,targets} from './pitch';
import type {UiStrings} from '@/lib/ui-strings';

function signed(n:number){return (n>0?'+':'')+n}

export function Monitor({t}:{t:UiStrings}){
  const m=useMonitor();
  const {mode,reading,target,take,traces}=m;
  const active=mode==='live'||mode==='example', ready=mode==='ready', ref=mode==='reference';
  const loading=mode==='permission'||mode==='loading', busy=active||loading;
  const demo=mode==='example'||mode==='demoEnd'||mode==='loading';
  const entries=Object.entries(traces);
  const current=active||ready?finishTrace(m.live,target).points:[];
  const lines:Line[]=demo||ready?[]:entries.filter(([k])=>!active||k!==take).map(([key,v])=>({key,points:v.points,stopped:true}));
  if(active||ready)lines.push({key:ready?'preview':demo?'demo':take,points:current,stopped:false});
  if(m.demo)lines.push({key:'demo',points:m.demo.points,stopped:false});

  const action=loading||mode==='demoEnd'?m.reset:active?m.stop:ready?()=>m.capture():m.microphone;
  const replace=!!traces[take];
  const label=loading?t.cancel:mode==='demoEnd'?t.returnPractice:ready?(replace?t.replace+' '+take:t.begin):
    mode==='live'?t.stop:mode==='example'?t.exampleStop:mode==='error'?t.retry:t.start;
  const status=mode==='error'?t[m.error as keyof UiStrings]:mode==='permission'?t.permission:
    ready?t.ready:ref?t.refState:mode==='loading'?t.loading:mode==='example'?t.exampleRun:
    mode==='demoEnd'?t.demoEnd:mode==='live'?(reading===null?t.silence:t.listen):
    entries.length===2?t.compared:entries.length?t.repeat:t.empty;
  const latest=m.demo??(mode==='stopped'?(traces[take]??entries[0]?.[1]):undefined);
  const pitch=latest?ending(latest.points):reading;
  const comparedTo=latest?.target??target;
  const delta=pitch===null?0:cents(pitch,comparedTo);
  const direction=delta < -10?'flat':delta>10?'sharp':'inTune';
  const marker=Math.min(100,Math.max(0,50+delta));
  const tone=target==='nearest'?'A4':target;
  const activeSummary=latest&&!demo?entries.find(([,v])=>v===latest)?.[0]:null;
  return <section id="tool" className="ss-tool monitor" aria-label={t.monitor} data-tool="phrase-monitor"
    data-capability="phrase-monitor" data-operation="phrase-monitor"
    data-task-reason={m.error==='noDevice'?'no_device':m.error||undefined}
    data-state={mode==='live'?'working':mode==='stopped'?'success':mode==='error'?'error':'idle'}>
    <div className="vt-head">
      <h2>{demo?t.demo:t.monitor}</h2>
      <div className="vt-options">
        <label><span>{t.target}</span>
          <select name="target" data-tool-input="target" value={target} disabled={busy||demo} onChange={e=>m.changeTarget(e.target.value)}>
            <option value="nearest">{t.nearest}</option>
            {Object.keys(targets).map(n=><option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label><span>{t.recordTo}</span>
          <select name="take" data-tool-input="take" value={take} disabled={busy||demo} onChange={e=>m.changeTake(e.target.value)}>
            {['1','2'].map(n=><option key={n} value={n}>{t.take} {n}</option>)}
          </select>
        </label>
      </div>
    </div>
    <div className="vt-instrument">
      <div className="vt-reading">
        <span className="vt-caption">{demo?t.demo:activeSummary?t.take+' '+activeSummary+' · '+t.ending:t.livePitch}</span>
        <output className="reading" aria-live="off" data-tone={pitch===null?'empty':direction}>
          <strong>{pitch===null?'—':note(pitch)}</strong>
          <span>{pitch===null?'— Hz':hz(pitch).toFixed(1)+' Hz'}</span>
          <b>{pitch===null?t.noNote:t[direction]+' · '+signed(delta)+' '+t.cents}</b>
        </output>
        <div className="vt-gauge" aria-hidden="true">
          {pitch!==null&&<i style={{left:marker+'%'}}/>}
        </div>
        <div className="vt-scale"><span>{t.flat}</span><span>{comparedTo==='nearest'?t.nearest:comparedTo}</span><span>{t.sharp}</span></div>
      </div>
      <Plot lines={lines} label={t.pitchTime} target={targets[comparedTo]} center={pitch===null?undefined:Math.round(pitch)}/>
    </div>
    {!demo&&!ready&&entries.length>0&&<div className="vt-results">
      {entries.map(([key,trace])=>{
        const last=ending(trace.points);
        if(last===null||mode==='live'&&key===take)return null;
        return <div key={key} data-result={key}><b>{t.take} {key}</b>
          <span>{t.ending} {note(last)} · {signed(cents(last,trace.target))} {t.cents}
          {trace.target!=='nearest'?' vs '+trace.target:''}</span></div>
      })}
    </div>}
    <div className="vt-controls">
      <div className="vt-actions">
        <button type="button" className="ss-primary" data-tool-run onClick={action}>{label}</button>
        {ready&&<button type="button" onClick={m.reset}>{t.micOff}</button>}
        {!busy&&!demo&&!ready&&<button className="example-link" type="button" data-reference aria-pressed={ref}
          onClick={ref?m.reset:m.reference}>{ref?t.pause:t.play+' '+tone}</button>}
        {!busy&&!ready&&!ref&&<button className="example-link" type="button" onClick={m.playExample}>{demo?t.replay:t.example}</button>}
      </div>
      <p role="status">{status}</p>
    </div>
    {!busy&&!demo&&!ready&&!ref&&(entries.length>0||m.undo)&&<div className="vt-history">
      {entries.length>0&&<button type="button" disabled={!replace} onClick={m.clear}>{t.clear}</button>}
      {m.undo&&<button type="button" onClick={m.restore}>{t.undo}</button>}
    </div>}
  </section>
}
