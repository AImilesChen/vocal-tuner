import type {Scored} from './scoreData';
import {byTime} from './scoreData';
import type {RecordItem} from './client';
import {examples} from './sample';

// A fixed calendar keeps the public demo independent of login, time and storage.
export const sampleEnd=+new Date(2026,11,25,23,59,59);
export const daysAgo=(n:number,minute=42)=>+new Date(2026,11,25-n,9,minute);
const daily=[29,26,23,20,18,15,13,10,7,4,2,0];
const errors=[32,26,28,21,17,20,14,9,19,10,8,6];
const name=['','Single note','Two-note warm-up','Three-note warm-up','','Mid-range pitch check'];
function score(age:number,notes:number[],offsets:number[],range='Mid',minute=42):Scored{
  const answers=offsets.map((cents,i)=>({pitch:notes[i]+cents/100,cents}));
  const n=notes.length;
  return {id:[range,n,age].join('-'),name:name[n],created:daysAgo(age,minute),seconds:n===5?12:5,takes:[],
    score:{v:1,notes,range,answers,...(n===5?{first:answers.map((a,i)=>i!==1?a:{pitch:notes[i]+.19,cents:19})}:{})}};
}
const mid=daily.map((age,i)=>score(age,[55,57,59],age===7?[6,-36,19]:age===0?[4,-24,6]:[4,-errors[i]-4,errors[i]]));
const extra=[...['High','Low'].flatMap((range,i)=>[7,4,0].map((age,j)=>{
  const root=i?43:67;
  return score(age,[root,root+2,root+4],j===1?[5,13,-9]:j?[4,-8,5]:[-12,4,18],range,12+i);
})),...[7,4,0].map((age,i)=>score(age,[55,57],i===1?[4,12]:i?[-3,5]:[10,-19],'Mid',18))];
export const tests=[0,4,10].map(age=>score(age,[55,59,57,62,60],[4,-7,-24,9,-3],'Mid',35));
export const tuner:RecordItem[]=[0,7,15,20].map((age,i)=>{
  const seconds=i===0?24:270;
  const item=examples[i%2?2:0];
  return {...item,id:'tuner-'+age,created:daysAgo(age,23),seconds,takes:item.takes.map(t=>({...t,
    points:t.points.map(([ms,pitch]):[number,number|null]=>[ms*seconds/item.seconds,pitch])}))};
});
export const library:RecordItem[]=[...mid,...extra,...tests,...tuner].sort((a,b)=>b.created-a.created);
export const series=[score(75,[55,57,59],[9,35,-45]),score(42,[55,57,59],[12,-33,39]),...mid,...extra].sort(byTime);
export const latest=mid[mid.length-1];
