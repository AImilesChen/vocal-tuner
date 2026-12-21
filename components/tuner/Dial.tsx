import {useEffect, useRef} from 'react';
import {cents, hz, note} from './pitch';

// The scale extends 10 degrees below horizontal on both sides.
// Draw the fixed calibration once per resize, rotate just the pointer on updates.
const cx=300, cy=247, radius=212, headroom=16;
const colors=['#64cbff','#6be8ff','#62f2c0','#ffe26b','#ffa742'];
function tint(value:number){
  const n=(value+50)/25;
  const i=Math.min(3,Math.floor(n));
  const channel=(j:number,k:number)=>parseInt(colors[j].slice(k,k+2),16);
  return 'rgb('+[1,3,5].map(k=>Math.round(channel(i,k)*(1-n+i)+channel(i+1,k)*(n-i))).join(',')+')';
}

function calibrate(ctx:CanvasRenderingContext2D){
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  const size=Math.min(35,Math.max(29,Math.round(7200/ctx.canvas.clientWidth)));
  ctx.font='500 '+size+'px "Barlow Condensed", sans-serif';
  ctx.fillStyle='#fffdf8';
  for(let v=-50;v<=50;v++){
    const a=v*Math.PI/90;
    const point=(r:number)=>[cx+r*Math.sin(a),cy-r*Math.cos(a)] as const;
    const major=v%10===0;
    ctx.strokeStyle=tint(v);
    ctx.lineWidth=major?3:1.5;
    ctx.beginPath();
    ctx.moveTo(...point(radius-(major?30:v%5===0?24:18)));
    ctx.lineTo(...point(radius+(major?9:0)));
    ctx.stroke();
    if(v<50){
      ctx.lineWidth=5;
      ctx.beginPath();
      ctx.arc(cx,cy,radius,a-Math.PI/2,a-Math.PI/2+Math.PI/90+.002);
      ctx.stroke();
    }
    if(major)ctx.fillText((v>0?'+':'')+v,...point(radius+30),66);
  }
}

function pointer(ctx:CanvasRenderingContext2D,color:string){
  ctx.strokeStyle=color;
  ctx.lineWidth=4;
  ctx.beginPath();
  ctx.moveTo(cx,cy-10);
  ctx.lineTo(cx,cy-radius);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx,cy,10,0,Math.PI*2);
  ctx.stroke();
}

function paint(node:HTMLCanvasElement){
  const factor=Math.max(1,window.devicePixelRatio*node.clientWidth/600);
  node.width=Math.round(600*factor);
  node.height=Math.round((336+headroom)*factor);
  const ctx=node.getContext('2d');
  ctx?.scale(factor,factor);
  ctx?.translate(0,headroom);
  return ctx;
}

export function Dial({pitch,target,caption}:{pitch:number|null;target:string;caption?:string}){
  const face=useRef<HTMLCanvasElement>(null);
  const needle=useRef<HTMLCanvasElement>(null);
  const delta=pitch===null?0:cents(pitch,target);
  const state=pitch===null?'':delta < -10?'Flat':delta > 10?'Sharp':'In tune';
  const color=!state?'#9eaab6':state==='Flat'?'#83e5ff':state==='Sharp'?'#ffc46c':'#70f5cd';
  useEffect(()=>{
    let disposed=false;
    const draw=()=>{
      if(disposed||!face.current||!needle.current)return;
      const scale=paint(face.current), hand=paint(needle.current);
      if(scale)calibrate(scale);
      if(hand)pointer(hand,color);
    };
    const observer=new ResizeObserver(draw);
    observer.observe(face.current!);
    document.fonts.load('500 29px "Barlow Condensed"').then(draw,draw);
    return ()=>{disposed=true;observer.disconnect()};
  },[color]);
  return <div className="dial">
    <canvas ref={face} aria-hidden="true"/>
    <canvas className="needle" ref={needle} aria-hidden="true"
      style={{transform:'rotate('+Math.max(-100,Math.min(100,delta*2))+'deg)'}}/>
    <output className="pitch-reading" aria-live="off">
      <strong>{pitch===null?'—':note(pitch)}</strong>
      <span>{pitch===null?'—':hz(pitch).toFixed(1)} Hz</span>
      {state&&<b style={{color}}>{delta>0?'+':''}{delta} cents · {state}</b>}
      {caption&&<small>{caption}</small>}
    </output>
  </div>;
}
