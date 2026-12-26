import test from 'node:test';
import assert from 'node:assert/strict';
import {sequenceTracker,drillNotes,keyboard,intervalErrors} from '../components/matching/melody.ts';
import {customNotes,deviation,summary,presets} from '../components/matching/round.ts';

function simulate(count,...parts){
  const tracker=sequenceTracker(count);
  let t=0,state;
  for(const [frames,pitch] of parts){
    for(let i=0;i<frames;i++){
      state=tracker(t,typeof pitch==='function'?pitch(i):pitch);
      if(state.pitches)return state;
      t+=.025;
    }
  }
  return state;
}
test('continuous singing measures the first stable pitches, including errors',()=>{
  const {pitches}=simulate(3,[20,55.04],[20,56.76],[20,59.06]);
  const answers=pitches.map((pitch,i)=>({pitch,cents:deviation(pitch,55+2*i)}));
  assert.deepEqual(answers.map(a=>a.cents),[4,-24,6]);
  assert.deepEqual(intervalErrors(answers),[-28,30]);
  assert.equal(summary(answers).median,6);
  assert.equal(summary(answers).hits,2);
});
test('a long note, vibrato, or a brief dropout cannot fill multiple slots',()=>{
  assert.equal(simulate(2,[90,i=>55+.22*Math.sin(i)],[2,null],[50,55]).index,1);
  assert.equal(simulate(3,[40,55],[30,57],[150,null]).index,2);
  assert.equal(simulate(2,[10,55],[5,null],[50,57]).index,1);
});
test('noise and transitions are ignored without requiring rests',()=>{
  assert.deepEqual(simulate(2,[8,NaN],[12,i=>i%2?50:53],[20,55],[18,i=>55+i/9],[20,57]).pitches,[55,57]);
  assert.deepEqual(simulate(2,[18,55],[12,null],[18,55]).pitches,[55,55]);
  assert.deepEqual(simulate(1,[15,57]).pitches,[57]);
});
test('wrong octave and reverse direction are scored in performance order',()=>{
  assert.deepEqual(simulate(2,[20,67],[20,57]).pitches,[67,57]);
  assert.deepEqual(intervalErrors([{cents:-30},{cents:-30}]),[0]);
  assert.equal(summary([{cents:12},{cents:-7}]).median,9.5);
});
test('presets and custom exercises remain in range with accurately placed black keys',()=>{
  assert.deepEqual(Object.values(presets).map(p=>drillNotes(p,false,3)),[[43,45,47],[55,57,59],[67,69,71]]);
  for(let lo=36;lo<=80;lo++)for(let hi=lo+4;hi<=84;hi++)for(const n of [1,2,3]){
    const notes=drillNotes(customNotes(lo,hi),true,n);
    assert.ok(notes.every(v=>v>=lo&&v<=hi));
    const keys=keyboard(notes);
    assert.equal(keys.length,11);
    for(const k of notes)assert.ok(keys.includes(k)||(keys.includes(k-1)&&keys.includes(k+1)));
  }
});
