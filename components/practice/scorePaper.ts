import {note} from '../tuner/pitch';
import {signed} from '../matching/Instruments';
import {format,stats,since,type ScoreReport} from './scoreData';

function text(c:CanvasRenderingContext2D,s:string,x:number,y:number,size:number,color:string,
  align:CanvasTextAlign='left',max=550,strong=false){
  c.textAlign=align;c.textBaseline='middle';c.fillStyle=color;
  c.font=(strong?'700 ':'500 ')+size+'px Inter, sans-serif';
  c.fillText(s,x,y,max);
}

export function drawScoreChart(c:CanvasRenderingContext2D,data:ScoreReport,w:number,h:number,print=false){
  const {records,request}=data;
  const ink=print?'#162c36':'#d0dfec',grid=print?'#c6d6dc':'#354b5c',mint=print?'#056c5d':'#70f2d1',blue=print?'#136ca0':'#68ccff';
  const small=w<450,fs=small?11:13;
  function line(x:number,y:number,x2:number,y2:number,color=grid,width=1){
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.stroke();
  }
  function dot(x:number,y:number,color:string,open=false){
    c.beginPath();c.arc(x,y,small?4:5,0,Math.PI*2);
    c.fillStyle=open?(print?'white':'#101a25'):color;c.fill();c.lineWidth=2;c.strokeStyle=color;c.stroke();
  }
  if(request.kind==='progress'){
    const metric=request.metric!,values=records.map(r=>stats(r.score)[metric]);
    const peak=metric==='accuracy'?100:Math.max(20,Math.ceil(Math.max(...values)/20)*20);
    const left=37,right=w-22,bottom=h-30;
    const max=data.sampleEnd??Date.now(),min=since(request.days!,max);
    const x=(t:number)=>left+(right-left)*Math.max(0,Math.min(1,(t-min)/Math.max(1,max-min)));
    const y=(v:number)=>bottom-(bottom-25)*v/peak;
    for(let i=0;i<=4;i++){
      const v=i*peak/4;
      line(left,y(v),right,y(v));text(c,String(v),left-6,y(v),fs,ink,'right');
    }
    const steps=small?3:5;
    for(let i=0;i<=steps;i++){
      const t=min+i*(max-min)/steps;
      text(c,new Date(t).toLocaleDateString('en-US',{month:'short',day:'numeric'}),x(t),bottom+19,fs,ink,
        i===0?'left':i===steps?'right':'center',small?53:72);
    }
    const points=records.map((r,i)=>[x(r.created),y(values[i])]);
    const last=points.at(-1)!;
    const fill=c.createLinearGradient(0,15,0,bottom);fill.addColorStop(0,mint+'40');fill.addColorStop(1,mint+'04');
    c.beginPath();c.moveTo(points[0][0],bottom);points.forEach(([a,b])=>c.lineTo(a,b));c.lineTo(last[0],bottom);c.fillStyle=fill;c.fill();
    points.forEach(([a,b],i)=>{if(i)line(...(points[i-1] as [number,number]),a,b,mint,2.6);dot(a,b,mint)});
    const label=format(values.at(-1)!)+(metric==='accuracy'?'%':' cents');
    const lx=Math.max(85,Math.min(last[0],w-42));
    // Keep the latest label clear of nearby scores on narrow charts.
    const nearby=points.filter(([x])=>Math.abs(x-lx)<48).map(([,y])=>y);
    const above=Math.min(...nearby)-23,below=Math.max(...nearby)+23;
    const ly=above>=12?above:below<bottom-10?below:12;
    c.fillStyle=mint;c.beginPath();c.roundRect(lx-39,ly-11,78,22,5);c.fill();
    text(c,label,lx,ly,fs,print?'white':'#081b19','center',70,true);
    return;
  }
  const score=records.at(-1)!.score,all=records.flatMap(item=>item.score.answers.map(a=>Math.abs(a.cents)));
  const extent=Math.max(40,Math.ceil(Math.max(...all)/20)*20);
  const left=small?49:68,right=w-(small?23:34),bottom=h-30;
  const x=(n:number)=>left+(n+extent)/(2*extent)*(right-left);
  c.fillStyle=mint+'16';c.fillRect(x(-10),0,x(10)-x(-10),bottom);
  for(let i=-2;i<=2;i++){
    const v=i*extent/2;
    line(x(v),0,x(v),bottom,v===0?mint+'99':grid);
    text(c,signed(v),x(v),bottom+17,fs,ink,'center',42);
  }
  score.notes.forEach((n,i)=>{
    const y=bottom*(i+.5)/score.notes.length;
    text(c,note(n),0,y,fs+3,ink,'left',left-5,true);
    line(left,y,right,y);
    const deltas=records.map(r=>r.score.answers[r.score.notes.indexOf(n)].cents);
    line(x(deltas[0]),y,x(deltas.length===1?0:deltas[1]),y,print?'#6ca4ad':'#629ca9',3);
    deltas.forEach((v,j)=>{
      const old=deltas.length===2&&!j;
      const color=deltas.length===1?(Math.abs(v)<=10?mint:v<0?blue:print?'#91620c':'#ffca69'):old?blue:mint;
      const close=deltas.length===2&&Math.abs(x(deltas[0])-x(deltas[1]))<14;
      dot(x(v),y+(close?(old?-6:6):0),color,old);
      const tight=close&&bottom/score.notes.length<55;
      const offset=tight?8:Math.min((bottom/score.notes.length)/2-7,close?21:17);
      const side=x(v)>right-48?-1:1;
      text(c,signed(v),x(v)+(tight?side*10:0),y+(old?-offset:offset),fs,color,
        tight?(side<0?'right':'left'):'center',44,true);
    });
  });
}

export function scorePaper(canvas:HTMLCanvasElement,logo:HTMLImageElement,data:ScoreReport,scale:number){
  canvas.width=612*scale;canvas.height=842*scale;
  const c=canvas.getContext('2d')!;
  c.scale(scale,scale);
  const green='#065d52',ink='#132733';
  c.fillStyle='white';c.fillRect(0,0,612,842);
  const rule=(y:number,color=green)=>{c.fillStyle=color;c.fillRect(36,y,540,1.5)};
  c.drawImage(logo,32,20,36,36);text(c,'Vocal Tuner',75,40,20,ink,'left',210,true);
  text(c,data.sampleEnd?'Sample practice report':'Practice report',576,40,15,green,'right');rule(67);
  text(c,data.title,36,99,25,ink,'left',540,true);
  text(c,data.subtitle+'   ·   '+data.range,36,130,15,ink,'left',540);
  c.fillStyle='#e5f6f1';c.fillRect(36,152,540,50);
  text(c,data.headline,49,177,20,green,'left',513,true);
  text(c,data.request.kind==='progress'?data.title:'Pitch by note · cents',36,227,16,ink,'left',270,true);
  if(data.request.kind==='comparison'){
    text(c,'○ '+data.labels[1],435,227,14,'#136ca0','right',118);
    text(c,'● '+data.labels[2],574,227,14,green,'right',118);
  }
  c.save();c.translate(36,248);drawScoreChart(c,data,540,255,true);c.restore();
  const step=Math.min(36,212/(data.rows.length+1));
  [data.labels,...data.rows].forEach((row,i)=>{
    rule(514+step*i,'#ced8df');
    row.forEach((s,j)=>text(c,s,j===0?36:j===row.length-1?574:402,514+step*(i+.5),15,j&&i&&j===row.length-1?green:ink,
      j===0?'left':'right',j?154:235,!i||j===row.length-1));
  });
  text(c,'Next practice',36,743,17,ink,'left',300,true);
  text(c,data.tip,36,770,15,ink,'left',540);rule(793);
  text(c,'vocaltuner.net',36,814,14,green);text(c,'1 / 1',576,814,14,ink,'right');
}

export async function scorePDF(data:ScoreReport,logo:HTMLImageElement){
  const {PDFDocument}=await import('pdf-lib');
  const pdf=await PDFDocument.create();
  pdf.setTitle('Vocal Tuner · Practice report');
  const canvas=document.createElement('canvas');
  scorePaper(canvas,logo,data,3);
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Unable to create PDF.'))));
  const image=await pdf.embedPng(await blob.arrayBuffer());
  pdf.addPage([612,842]).drawImage(image,{x:0,y:0,width:612,height:842});
  return new Blob([new Uint8Array(await pdf.save())],{type:'application/pdf'});
}
