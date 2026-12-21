import {useEffect,useRef,useState} from 'react';
import {note,type Sample} from './pitch';

export type Line={key:string;points:Sample[];stopped:boolean};

export function Plot({lines,label,target,center}:{lines:Line[];label:string;target?:number;center?:number}){
  const host=useRef<HTMLDivElement>(null);
  const [width,setWidth]=useState(320);
  useEffect(()=>{
    const node=host.current!;
    const resize=new ResizeObserver(([entry])=>setWidth(Math.max(160,Math.round(entry.contentRect.width))));
    resize.observe(node);
    return ()=>resize.disconnect();
  },[]);

  const height=width<540?198:242, left=45, right=width-22, top=20, bottom=height-34;
  let low=Infinity, high=-Infinity, end=lines.length&&lines.every(l=>l.stopped)?1:4;
  for(const line of lines)for(const {m,t} of line.points){
    end=Math.max(end,t);
    if(m!==null){low=Math.min(low,m);high=Math.max(high,m)}
  }
  const anchor=target??(isFinite(low)?Math.round((low+high)/2):center??69);
  low=Math.min(Math.floor(low),anchor-2);
  high=Math.max(Math.ceil(high),anchor+2);
  const step=Math.ceil((high-low)/5);
  const ticks=[anchor];
  for(let m=anchor-step;m>=low;m-=step)ticks.unshift(m);
  for(let m=anchor+step;m<=high;m+=step)ticks.push(m);
  const x=(t:number)=>left+(right-left)*t/end;
  const y=(m:number)=>bottom-(bottom-top)*(m-low)/(high-low);
  const divisions=width<480?2:4;
  return <div ref={host} className="plot" data-tool-output={lines.length?'phrase-monitor':undefined}>
    <svg className="pitch-plot" role="img" aria-label={label} viewBox={`0 0 ${width} ${height}`} height={height}>
      <title>{label}</title>
      {ticks.map(m=><g key={m} className={m===target?'target-row':undefined}>
        <path stroke={m===target?'#507c68':'#d9e5df'} strokeDasharray={m===target?'4 4':undefined} d={`M${left} ${y(m)}H${right}`}/>
        <text x={left-9} textAnchor="end" y={y(m)+5}>{note(m)}</text>
      </g>)}
      {Array.from({length:divisions+1},(_,i)=>{
        const t=end*i/divisions;
        return <g key={i}><path stroke="#e0eae4" d={`M${x(t)} ${top}V${bottom}`}/>
          <text x={x(t)} textAnchor={i===divisions?'end':'middle'} y={height-10}>{+t.toFixed(1)} s</text></g>
      })}
      {lines.map(l=>{
        let connected=false;
        const d=l.points.map(p=>{
          if(p.m===null){connected=false;return ''}
          const cmd=connected?'L':'M';connected=true;
          return cmd+x(p.t).toFixed(1)+' '+y(p.m).toFixed(1)+(cmd==='M'?'l0 0':'');
        }).join(' ');
        return <path key={l.key} data-stopped-trace={l.stopped?l.key:undefined} d={d}
          fill="none" stroke={l.key==='2'?'#a33662':'#125750'} strokeWidth={width<540?2.6:3.4}
          strokeLinecap="round" strokeLinejoin="round" strokeDasharray={l.key==='2'?'8 6':undefined}/>
      })}
    </svg>
  </div>;
}
