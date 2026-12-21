// node --experimental-strip-types --test tests/tuner.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import {cents, ending, finishTrace, hz, makeDetector, note, targets} from '../components/tuner/pitch.ts';

test('nearest note and fixed targets are distinct',()=>{
  assert.equal(cents(57,'nearest'),0);
  assert.equal(cents(57,'A4'),-1200);
  assert.equal(targets.C2,36);
  assert.equal(targets.C6,84);
  assert.equal(hz(targets.A4),440);
  assert.equal(note(66),'F♯4');
});

test('stable tones at two sample rates, silence and +/-20 cents',()=>{
  for(const rate of [44100,48000]){
    const detect=makeDetector();
    assert.equal(detect(new Float32Array(2048),rate),null);
    for(const [f,n,delta] of [[110,'A2',0],[220,'A3',0],[261.626,'C4',0],[435,'A4',-20],[440,'A4',0],[445,'A4',20],[880,'A5',0]]){
      const m=detect(Float32Array.from({length:2048},(_,i)=>0.25*Math.sin(2*Math.PI*f*i/rate)),rate);
      assert.notEqual(m,null);
      assert.equal(note(m),n);
      assert.equal(cents(m,'nearest'),delta);
    }
  }
});

test('leading silence is trimmed and gaps are kept',()=>{
  const points=[null,69,null,70].map((m,t)=>({m,t}));
  assert.deepEqual(finishTrace(points,'A4').points,[{t:0,m:69},{t:1,m:null},{t:2,m:70}]);
  assert.deepEqual(finishTrace([{t:0,m:null}],'nearest').points,[]);
  assert.equal(points[1].t,1);
});

test('the ending uses only the final continuous voiced section and ignores trailing silence',()=>{
  const series=ms=>ms.map((m,i)=>({m,t:i/10}));
  assert.equal(ending(series([null,null])),null);
  assert.equal(ending(series([62,null,69,69.2,69,null])),69);
  assert.equal(ending(series([56,56,56,56,56,69,69,69,null])),69);
  assert.equal(ending(series([60,null,66,68])),67);
});
