import {useEffect,useRef,useState} from 'react';
import {note,type Sample} from './pitch';
import {MicOff} from 'lucide-react';

export type Line={key:string;points:Sample[];stopped:boolean};

export function Plot({lines,label,target,center,idle,mini=false}:{mini?:boolean;lines:Line[];label:string;target?:number;center?:number;idle?:boolean}){
  const host=useRef<HTMLDivElement>(null);
  const [width,setWidth]=useState(320);
  const [height,setHeight]=useState(182);
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>{
      setWidth(Math.max(mini?52:160,Math.round(entry.contentRect.width)));
      setHeight(Math.max(mini?26:90,Math.round(entry.contentRect.height)));
    });
    observer.observe(host.current!);
    return ()=>observer.disconnect();
  },[mini]);
  const compact=height<255, left=mini?5:compact?41:60, right=width-(mini?6:compact?18:32), top=mini?6:compact?13:27, bottom=height-(mini?6:compact?33:68);
  let low=Infinity, high=-Infinity, end=lines.length&&lines.every(l=>l.stopped)?1:4;
  for(const line of lines)for(const {m,t} of line.points){
    end=Math.max(end,t);
    if(m!==null){low=Math.min(low,m);high=Math.max(high,m)}
  }
  const anchor=target??(isFinite(low)?Math.round((low+high)/2):center??69);
  if(mini&&isFinite(low)){
    if(high-low<.25){low-=.125;high+=.125}
  }else{
    low=Math.min(Math.floor(low),anchor-1);
    high=Math.max(Math.ceil(high),anchor+1);
  }
  const step=Math.ceil((high-low)/(height<150?2:height<260?3:5));
  const ticks=[anchor];
  for(let m=anchor-step;m>=low;m-=step)ticks.unshift(m);
  for(let m=anchor+step;m<=high;m+=step)ticks.push(m);
  const x=(t:number)=>left+(right-left)*t/end;
  const y=(m:number)=>bottom-(bottom-top)*(m-low)/(high-low);
  const divisions=width<300||end>99?2:4;
  const timePrecision=end<2?2:1;
  return <div ref={host} className="plot" data-tool-output={lines.length?'phrase-monitor':undefined}>
    <svg className="pitch-plot" role="img" aria-label={label} viewBox={`0 0 ${width} ${height}`} height={height}>
      <title>{label}</title>
      {!mini&&ticks.map(m=><g key={m} className={m===target?'target-row':undefined}>
        <path stroke={m===target?'#70f5cd':m===anchor?'#94a3b2':'#404c59'} strokeDasharray={m===target?'5 4':undefined} d={`M${left} ${y(m)}H${width-5}`}/>
        <text x={left-10} textAnchor="end" y={y(m)} dy=".34em">{note(m)}</text>
      </g>)}
      {!mini&&Array.from({length:divisions+1},(_,i)=>{
        const t=end*i/divisions;
        return <g key={i}><path stroke="#404c59" d={`M${x(t)} 5V${bottom+9}`}/>
          <text className="time" x={x(t)} textAnchor={i===divisions&&end>9?'end':'middle'} y={height-6}>{+t.toFixed(timePrecision)} s</text></g>
      })}
      {lines.map(l=>{
        let connected=false;
        const d=l.points.map(p=>{
          if(p.m===null){connected=false;return ''}
          const cmd=connected?'L':'M';connected=true;
          return cmd+x(p.t).toFixed(1)+' '+y(p.m).toFixed(1)+(cmd==='M'?'l0 0':'');
        }).join(' ');
        const tip=l.points.at(-1);
        const color=l.key==='2'?'#69cdfb':'#65f3c5';
        return <g key={l.key}><path data-stopped-trace={l.stopped?l.key:undefined} d={d}
          fill="none" stroke={color} strokeWidth={mini&&width>230?3:compact?2:3.5}
          strokeLinecap="round" strokeLinejoin="round" strokeDasharray={l.key==='2'?(compact?'5 4':'9 8'):undefined}/>
          {tip&&tip.m!==null&&<circle cx={x(tip.t)} cy={y(tip.m)} r={mini&&width<230?3:compact?4:7} fill={color}/>}
        </g>
      })}
    </svg>
    {idle&&<MicOff className="plot-muted" aria-hidden="true" strokeWidth={1.6}/>}
  </div>;
}
