export function describeChange(before:number,after:number){
  const gain=Math.abs(before)-Math.abs(after);
  return gain===0?['Same deviation','at the finish']:
    [Math.abs(gain)+(Math.abs(gain)===1?' cent':' cents'),gain>0?'closer at the finish':'farther from target at the finish'];
}

export function chartRange(peak:number){
  const steps=[20,25,50,100,200,250,500,1000,2000,3000,4000];
  return 2*(steps.find(step=>step*2>=peak)??Math.ceil(peak/2));
}

export function compactDates(a:number,b:number){
  const first=new Date(a),last=new Date(b),years=first.getFullYear()!==last.getFullYear();
  const label=(d:Date)=>d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:years?'numeric':undefined});
  const labels=[label(first),label(last)];
  const range=years?labels.join(' – '):
    labels[0]+' – '+(first.getMonth()===last.getMonth()?last.getDate():labels[1])+', '+last.getFullYear();
  return {range,labels};
}
