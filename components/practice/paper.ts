import {plot,type Comparison} from './comparison';

// Use the same print composition for the in-app preview and the PDF.
// Text that may contain arbitrary Unicode uses browser font fallback.
// The chart and heading are drawn at 288 dpi, numeric table text stays selectable.
const width=612,height=792;
export function paper(canvas:HTMLCanvasElement,logo:HTMLImageElement,data:Comparison,scale:number,print=false){
  canvas.width=width*scale;canvas.height=height*scale;
  const ctx=canvas.getContext('2d')!;
  if(!ctx)throw Error('Could not create the report.');
  ctx.scale(scale,scale);
  const green='#06574f',ink='#10191c';
  ctx.fillStyle='white';ctx.fillRect(0,0,width,height);
  function label(text:string,x:number,y:number,font:string,max:number,color=ink,right=false){
    ctx.font=font;ctx.fillStyle=color;ctx.textAlign=right?'right':'left';
    ctx.fillText(text,x,y,max);
  }
  function rule(y:number,color=green,weight=2){
    ctx.fillStyle=color;ctx.fillRect(38,y,536,weight);
  }
  ctx.drawImage(logo,35,20,44,44);
  label('Vocal Tuner',88,55,'700 31px "Barlow Condensed"',360);
  rule(78);
  label('Practice report',38,147,'700 61px "Barlow Condensed"',536);
  const small='500 18px Inter';
  ctx.font=small;
  const available=520-ctx.measureText(data.range).width;
  const title=Array.from(data.title);
  ctx.font='650 20px Inter';
  while(title.length>1&&ctx.measureText(title.join('')+'…').width>available)title.pop();
  label(title.join('')+(title.join('')===data.title?'':'…'),38,182,'650 20px Inter',available);
  label(data.range,574,182,small,332,ink,true);
  rule(198,'#a9bcbe',1);
  const headline=data.change.join(' ');
  ctx.font='700 40px "Barlow Condensed"';
  const size=Math.min(40,40*532/ctx.measureText(headline).width);
  const heading='700 '+size+'px "Barlow Condensed"';
  label(data.change[0],38,253,heading,536,green);
  label(data.change[1],38+ctx.measureText(data.change[0]+' ').width,253,heading,536,ink);
  label(data.subtitle,38,301,small,165);
  data.lines.forEach((line,i)=>{
    const x=217+i*185;
    ctx.beginPath();ctx.moveTo(x,295);ctx.lineTo(x+32,295);
    ctx.strokeStyle=i?'#039574':'#1385c7';ctx.lineWidth=3;ctx.setLineDash(i?[]:[6,4]);ctx.stroke();
    label(line.legend,x+39,301,'700 18px "Barlow Condensed"',137);
  });
  ctx.save();ctx.translate(28,320);plot(ctx,data,557,208,true);ctx.restore();
  const text:{value:string;x:number;y:number;bold:boolean;color:string;size:number}[]=[];
  [['Metric',...data.labels],...data.rows].forEach((row,i)=>{
    rule(584+i*43,'#87999b',1);
    row.forEach((value,j)=>text.push({value,x:[42,232,412][j],y:571+i*43,
      bold:i>0&&(j===0||value==='0 cents'),color:value==='0 cents'?green:ink,size:18}));
  });
  rule(748);
  text.push({value:'vocaltuner.net',x:38,y:774,bold:true,size:14,color:ink});
  if(!print)for(const t of text){
    label(t.value,t.x,t.y,(t.bold?700:500)+' '+t.size+'px Inter',160,t.color);
  }
  return text;
}

export async function createReport(data:Comparison,logo:HTMLImageElement){
  const {PDFDocument,StandardFonts,rgb}=await import('pdf-lib');
  const pdf=await PDFDocument.create();
  pdf.setTitle('Vocal Tuner · Practice report');
  pdf.setCreator('Vocal Tuner');
  const page=pdf.addPage([width,height]);
  const canvas=document.createElement('canvas');
  const text=paper(canvas,logo,data,4,true);
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(
    image=>image?resolve(image):reject(Error('Could not prepare the PDF.')),'image/png'));
  canvas.width=canvas.height=0;
  const image=await pdf.embedPng(await blob.arrayBuffer());
  page.drawImage(image,{x:0,y:0,width,height});
  const normal=await pdf.embedFont(StandardFonts.Helvetica);
  const bold=await pdf.embedFont(StandardFonts.HelveticaBold);
  for(const t of text){
    page.drawText(t.value,{font:t.bold?bold:normal,x:t.x,y:height-t.y,size:t.size,
      color:t.color==='#06574f'?rgb(.02,.34,.31):rgb(.06,.10,.11)});
  }
  return new Blob([new Uint8Array(await pdf.save())],{type:'application/pdf'});
}
