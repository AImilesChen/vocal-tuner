import {ending,hz,targets} from '../tuner/pitch';
import {unpack,type RecordItem} from './client';
import {chartRange,compactDates,describeChange} from './metrics';

export type Choice={id:string;take:number};
export type Comparison=ReturnType<typeof compare>;
export function compare(selected:{item:RecordItem;take:number}[]){
  const ordered=selected.slice().sort((a,b)=>a.item.created-b.item.created);
  const {range,labels}=compactDates(ordered[0].item.created,ordered[1].item.created);
  const target=ordered[0].item.takes[ordered[0].take].target;
  if(!Object.hasOwn(targets,target)||ordered[1].item.takes[ordered[1].take].target!==target||labels[0]===labels[1])
    throw Error('Choose two different days with the same target note.');
  const midi=targets[target];
  const frequency=(m:number)=>+hz(m).toFixed(1)+' Hz';
  let peak=0;
  const lines=ordered.map(({item,take},i)=>{
    const {duration,points}=unpack(item.takes[take]);
    const last=ending(points);
    if(last===null)throw Error('This take has no detected pitch.');
    const samples=points.map(({t,m})=>{
      const value=m===null?null:Math.round((m-midi)*100);
      if(value!==null)peak=Math.max(peak,Math.abs(value));
      return {t,value};
    });
    return {samples,duration,pitch:frequency(last),delta:Math.round((last-midi)*100),legend:labels[i]+' · Take '+(take+1)};
  });
  const [a,b]=ordered;
  const title=a.item.name===b.item.name?a.item.name:target+' comparison';
  const change=describeChange(lines[0].delta,lines[1].delta);
  const rows=[
    ['Duration',...lines.map(l=>l.duration.toFixed(1)+' s')],
    ['Ending pitch',...lines.map(l=>l.pitch)],
    ['Deviation',...lines.map(l=>(l.delta>0?'+':'')+l.delta+(Math.abs(l.delta)===1?' cent':' cents'))]
  ];
  return {title,target,subtitle:'Target '+target+' · '+frequency(midi),range,labels,change,lines,rows,
    pair:ordered.map(({item,take})=>({id:item.id,take})),limit:chartRange(peak),end:Math.max(...lines.map(l=>l.duration))};
}

// Draw the same elapsed-time and cents axes for the interactive chart and the printout.
export function plot(ctx:CanvasRenderingContext2D,data:Comparison,width:number,height:number,print=false){
  ctx.save();
  const small=width<530;
  const size=print?14:small?12:15;
  const fg=print?'#18252c':'#c1d1e0';
  const grid=print?'#ccd5da':'#314350';
  const mint=print?'#039574':'#70f5cd',sky=print?'#1385c7':'#69cdfb';
  const left=size*(data.limit>999?3.9:data.limit>99?3.2:2.6),right=width-size*(data.end>=100?2.1:1.65);
  const top=size*.85,bottom=height-size*2;
  const x=(t:number)=>left+t/data.end*(right-left);
  const y=(v:number)=>top+(1-v/data.limit)*(bottom-top)/2;
  ctx.font='500 '+size+'px Inter, sans-serif';
  ctx.textBaseline='middle';
  ctx.lineWidth=1;ctx.strokeStyle=grid;ctx.fillStyle=fg;
  ctx.textAlign='right';
  for(let i=-2;i<=2;i++){
    const v=i*data.limit/2,py=y(v);
    ctx.beginPath();ctx.moveTo(left,py);ctx.lineTo(right,py);ctx.stroke();
    ctx.fillText((v>0?'+':'')+v,left-7,py);
  }
  ctx.textAlign='center';
  const ticks=width<360&&(data.end>9||data.end<2)?2:4;
  for(let i=0;i<=ticks;i++){
    const t=i*data.end/ticks,px=x(t);
    ctx.beginPath();ctx.moveTo(px,top);ctx.lineTo(px,bottom+4);ctx.stroke();
    ctx.fillText(+t.toFixed(data.end<.4?3:data.end<4?2:1)+' s',px,height-size*.75);
  }
  ctx.fillStyle=print?'#00977820':'#70f5cd28';
  ctx.fillRect(left,y(0)-size*.32,right-left,size*.64);
  ctx.lineJoin='round';ctx.lineCap='round';
  data.lines.forEach((line,i)=>{
    const color=i?mint:sky;
    ctx.strokeStyle=color;ctx.fillStyle=color;
    ctx.setLineDash(i?[]:small?[5,5]:[8,7]);
    ctx.lineWidth=print?2.6:small?2.3:3.2;
    ctx.beginPath();
    let connected=false,tip:[number,number]|undefined;
    for(const sample of line.samples){
      if(sample.value===null){connected=false;continue}
      tip=[x(sample.t),y(sample.value)];
      if(connected)ctx.lineTo(...tip);
      else ctx.moveTo(...tip);
      connected=true;
    }
    ctx.stroke();
    if(tip){ctx.beginPath();ctx.arc(...tip,small||print?4.5:6,0,2*Math.PI);ctx.fill()}
  });
  ctx.restore();
}
