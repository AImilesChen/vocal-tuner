// The original JSON columns hold either an array of two tuner takes or a
// versioned, compact score. No recording, free-form metadata or trace required.
const starts={Low:43,Mid:55,High:67};
const sizes=[1,2,3,5];
export function scoreKey({notes}){
  // Five independent questions can be shuffled. Melody order is significant.
  return (notes.length===5?[...notes].sort((a,b)=>a-b):notes).join('.');
}

export function normalizeScore(raw){
  if(!raw||raw.v!==1||!Array.isArray(raw.notes))return null;
  const {range,notes}=raw,n=notes.length;
  if(!sizes.includes(n)||new Set(notes).size!==n||notes.some(m=>!Number.isInteger(m)||m<36||m>84))return null;
  if(typeof range!=='string'||!(range==='Custom'||Object.hasOwn(starts,range)))return null;
  if(n<5&&notes.some((m,i)=>m!==notes[0]+i*2))return null;
  if(range!=='Custom'){
    const root=starts[range];
    if(n===5?scoreKey(raw)!==[0,2,4,5,7].map(i=>root+i).join('.'):notes[0]!==root+(n===1?2:0))return null;
  }
  function answers(values){
    if(!Array.isArray(values)||values.length!==n||values.some(m=>!Number.isFinite(m)||m<32||m>92))return null;
    return values.map((pitch,i)=>{
      const gap=pitch-notes[i];
      return {pitch,cents:Math.sign(gap)*Math.round(Math.abs(gap)*100+1e-9)||0};
    });
  }
  const current=answers(raw.pitches);
  if(!current)return null;
  const result={v:1,range,notes,answers:current};
  if(raw.first!==undefined){
    const first=answers(raw.first);
    if(n!==5||!first)return null;
    result.first=first;
  }
  return result;
}

export function validReport(report,rows,day){
  if(!rows.length||rows.length!==report.ids.length)return false;
  const values=rows.map(row=>JSON.parse(row.preview));
  if(values.some(s=>s?.v!==1||scoreKey(s)!==scoreKey(values[0])))return false;
  if(report.kind==='single')return rows.length===1;
  if(report.kind==='comparison')return rows.length===2&&day.format(rows[0].created)!==day.format(rows[1].created);
  if(report.kind!=='progress'||rows.length<2||![7,30,90].includes(report.days))return false;
  if(!['pitch','accuracy','interval'].includes(report.metric))return false;
  if(report.metric==='interval'&&![2,3].includes(values[0].notes.length))return false;
  const serial=t=>{
    const p=Object.fromEntries(day.formatToParts(t).map(({type,value})=>[type,value]));
    return Date.UTC(+p.year,p.month-1,+p.day);
  };
  const today=serial(Date.now());
  return rows.every(r=>today-serial(r.created)<report.days*86400000&&serial(r.created)<=today);
}
