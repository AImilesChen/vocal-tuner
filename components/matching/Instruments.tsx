import {memo,useId} from 'react';
import {AudioLines,Headphones,Mic,MicOff,Volume2} from 'lucide-react';
import {note,hz} from '../tuner/pitch';
import type {Answer} from './round';
import {inTune} from './round';

const seq=(n:number)=>Array.from({length:n},(_,i)=>i);
const fixed=(v:number)=>Number(v.toFixed(3));
export const tint=(d:number)=>inTune(d)?'var(--accent)':d<0?'var(--flat)':'var(--sharp)';
export const signed=(d:number)=>d>0?'+'+d:d<0?'−'+Math.abs(d):'0';

const Wave=memo(function Wave({side,quiet}:{side:number;quiet:boolean}){
  return <g transform={side===1?'translate(740 0) scale(-1 1)':undefined}>
    {seq(18).map(j=>{
      const v=j/17;
      const d=seq(101).map(i=>{
        const u=i/100;
        const dy=Math.sin(Math.PI*(u*2.5+v*.8+side*.22))*Math.pow(Math.sin(Math.PI*u),1.3);
        const amp=(quiet?10:78)*(.27+.73*Math.cos(v*Math.PI)**2);
        return (i?'L':'M')+fixed(3+u*239)+' '+fixed(130+dy*amp);
      }).join(' ');
      return <path key={j} d={d} fill="none" stroke={j<8?'var(--flat)':'currentColor'} strokeWidth={j===17?1.8:1} opacity={.15+.68*(2*v-1)**2}/>;
    })}
  </g>;
});

const ticks=seq(96).map(i=><line key={i} transform={'rotate('+i*3.75+' 370 130)'} x1="370" x2="370" y1="16" y2={i%4?22:29} stroke={i%4?'#405968':'currentColor'} strokeWidth="1.7"/>);
export function Pulse({mode,progress,level}:{mode:string;progress:number;level:number}){
  const glow=useId();
  const sing=mode==='sing',listen=mode==='listen'||mode==='preview',blocked=mode==='blocked'||mode==='device',retry=mode==='retry';
  const Icon=sing?Mic:blocked?MicOff:listen?Volume2:retry?AudioLines:Headphones;
  return <svg aria-hidden="true" viewBox="0 0 740 260" className="pm-pulse" style={{color:blocked?'var(--sharp)':listen||retry?'var(--flat)':'var(--accent)'}}>
    <defs><radialGradient id={glow}><stop stopColor="currentColor" stopOpacity=".19"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></radialGradient></defs>
    <circle cx="370" cy="130" r="172" fill={'url(#'+glow+')'}/>
    {[-1,1].map(side=><g key={side} className={side<0?'pm-left':'pm-right'}>{sing?<g>{seq(42).map(i=>{
      const x=370+side*(130+i*5.7);
      const h=2+level*(12+68*Math.sin(i*.074+.55)**2)*(.38+.62*Math.abs(Math.sin(i*1.94+side*.6)));
      return <line key={i} x1={x} x2={x} y1={130-h} y2={130+h} stroke="currentColor" strokeWidth="3.3" strokeLinecap="round"/>;
    })}</g>:<Wave side={side} quiet={blocked||retry}/>}</g>)}
    {ticks}
    <circle cx="370" cy="130" r="119" fill="none" stroke="#334956"/>
    <circle cx="370" cy="130" r="119" fill="none" pathLength="1" stroke="currentColor" strokeWidth="3" strokeDasharray={progress+' 1'} transform="rotate(-90 370 130)"/>
    <circle cx="370" cy="130" r="83" fill="#11242e" stroke="currentColor" strokeOpacity=".32"/>
    <circle cx="370" cy="130" r="82" fill={'url(#'+glow+')'}/>
    <Icon x="333" y="93" width="74" height="74" strokeWidth={1.55}/>
  </svg>
}

export function Gauge({d}:{d:number}){
  return <svg viewBox="0 0 400 226" aria-hidden="true">
      {seq(101).map(i=>{
        const k=i-50,a=k*2.016;
        const x=fixed(200+176*Math.sin(a*Math.PI/180)),y=fixed(185-176*Math.cos(a*Math.PI/180));
        return <g key={k}>
          <line x1="200" x2="200" y1="31" y2={k%10?39:49} transform={'rotate('+a+' 200 185)'} stroke={tint(k)} strokeWidth={k%10?1.5:3}/>
          {k%10===0&&<text x={x} y={y} fill={k?'#c2d2df':'var(--accent)'}>{signed(k)}</text>}
        </g>;
      })}
      <g transform={'rotate('+Math.max(-50,Math.min(d,50))*2.016+' 200 185)'} stroke={tint(d)} strokeWidth="3">
        <path d="M200 185V33"/><circle cx="200" cy="33" r="4" fill={tint(d)}/>
        <circle cx="200" cy="185" r="7" fill="var(--background)"/>
      </g>
    </svg>;
}

export function Feedback({target,answer}:{target:number;answer:Answer}){
  const d=answer.cents, octave=Math.abs(Math.abs(d)-1200)<=10;
  const title=octave?'One octave '+(d<0?'low':'high'):inTune(d)?'In tune':Math.abs(d)+' cents '+(d<0?'flat':'sharp');
  const hint=octave?'Match the octave as well as the note.':inTune(d)?signed(d)+' cents from the target.':
    'Sing '+(Math.abs(d)<50?'a little ':'')+(d<0?'higher':'lower')+' next time.';
  return <div className="pm-feedback">
    <Gauge d={d}/>
    <h2 style={{color:tint(d)}}>{title}</h2><p>{hint}</p>
    <div className="pm-values">{[target,answer.pitch].map((n,i)=><div key={i}>{i?'You sang':'Target'} <b>{note(n)} · {+hz(n).toFixed(1)} Hz</b></div>)}</div>
  </div>
}

export function Score({answers,hits}:{answers:(Answer|null)[];hits:number}){
  const sector=360/answers.length;
  return <div className="pm-score">
    <svg viewBox="0 0 260 260" aria-hidden="true">
      <circle cx="130" cy="130" r="109" stroke="#4b616e" strokeWidth="5" fill="none" pathLength="100" strokeDasharray=".2 .8"/>
      {answers.map((a,i)=><circle key={i} cx="130" cy="130" r="121" stroke={a?tint(a.cents):'#354657'} fill="none" strokeWidth="9" strokeLinecap="round" pathLength="360" strokeDasharray={(sector-6)+" 360"} transform={'rotate('+(i*sector-87)+' 130 130)'}/>)}
    </svg>
    <div><strong>{hits} / {answers.length}</strong>In tune</div>
  </div>
}

export function Keys({notes}:{notes:number[]}){
  const low=notes[0],high=notes[notes.length-1],from=Math.max(36,Math.min(60,12*Math.round(((low+high)/2-12)/12)));
  const whites=seq(25).map(i=>i+from).filter(n=>!note(n).includes('♯'));
  const active=(n:number)=>n>=low&&n<=high?'pm-lit':'';
  return <div className="pm-keys" aria-hidden="true">{whites.map((n,i)=><div className={active(n)} key={n}>
    {whites[i+1]===n+2&&<i className={active(n+1)}/>}{n%12===0&&<span>{note(n)}</span>}
  </div>)}</div>
}
