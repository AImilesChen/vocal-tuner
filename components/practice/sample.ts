import type {RecordItem} from './client';

// Local dates keep the same labels for the example in every time zone.
// The final 300 ms are stable, matching the tuner's actual ending-pitch metric.
function example(day:number,scales=false):RecordItem{
  const seconds=scales?32:8;
  const takes=[0,1].map(take=>{
    const points:[number,number][]=Array.from({length:161},(_,i)=>{
      const t=i/160;
      const wobble=1.2*Math.sin(51*t)+0.7*Math.sin(97*t);
      const taper=Math.min(1,Math.max(0,(.925-t)*10));
      let offset:number;
      if(scales){
        offset=120*Math.sin(t*11+take*.6)-50*Math.cos(t*18)+wobble*9+(take?0:135);
      }else if(!take){
        offset=(day===21?-24:16)+8*Math.cos(t*11)+3*Math.sin(t*28)+wobble;
      }else if(day===21){
        offset=-2+taper*(29*Math.exp(-11*t)+6*Math.sin(12*t-1)*Math.exp(-1.3*t)+2*Math.sin(32*t)+wobble);
      }else{
        offset=-20+taper*(-16*Math.exp(-9*t)+10*Math.sin(10*t-.3)+3*Math.sin(25*t)+wobble);
      }
      return [seconds*500*t,6900+Math.round(offset)];
    });
    return {target:scales?'nearest':'A4',points};
  });
  return {
    id:scales?'scales':'a4-'+day, name:scales?'Morning scales':'A4 warm-up',
    created:+new Date(2026,11,day,9,scales?35:day===21?42:26),seconds,takes
  };
}

export const examples=[example(21),example(21,true),example(14)];
export const examplePair=[examples[2],examples[0]].map(item=>({item,take:1}));
