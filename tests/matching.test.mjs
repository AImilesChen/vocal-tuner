import test from 'node:test';
import assert from 'node:assert/strict';
import {presets,customNotes,sequence,deviation,inTune,summary} from '../components/matching/round.ts';
import {makeHoldTracker} from '../components/range/measurement.ts';
import {hz,makeDetector} from '../components/tuner/pitch.ts';

test('custom range and starting note produce five playable distinct targets',()=>{
  for(let a=33;a<=91;a++)for(let b=a;b<=91;b++){
    const ns=customNotes(a,b);
    const width=Math.min(84,b)-Math.max(36,a);
    if(width<4){assert.equal(ns.length,0);continue}
    assert.equal(new Set(ns).size,5);
    const margin=width>=8?2:0;
    assert.ok(ns[0]>=Math.max(36,a)+margin&&ns[4]<=Math.min(84,b)-margin);
  }
  for(let m=36;m<=84;m++){
    const ns=sequence(customNotes(36,84,m),m);
    assert.equal(ns[0],m);
    assert.equal(new Set(ns).size,5);
    assert.ok(ns.every((n,i)=>n>=36&&n<=84&&(!i||Math.abs(n-ns[i-1])<=5)));
  }
  for(const ns of Object.values(presets))assert.deepEqual(sequence(ns).sort((a,b)=>a-b),ns);
});

test('signed deviations preserve octaves and include both ten-cent endpoints',()=>{
  for(const cents of [-1200,-11,-10,0,10,11,1200]){
    const result=deviation(57+cents/100,57);
    assert.equal(result,cents);
    assert.equal(inTune(result),Math.abs(cents)<=10);
  }
  assert.equal(deviation(57+12*Math.log2(217/220),57),-24);
});

test('stable measurement preserves fractional MIDI values from synthetic input',()=>{
  for(const rate of [44100,48000])for(const cents of [-1200,-24,0,16,1200]){
    const target=57, freq=hz(target+cents/100);
    const detect=makeDetector(4096,hz(32.5)),hold=makeHoldTracker();
    const samples=Float32Array.from({length:4096},(_,i)=>.4*Math.sin(2*Math.PI*freq*i/rate));
    const value=detect(samples,rate);
    for(let i=0;i<20;i++)assert.equal(hold(i/40,value).median,undefined);
    const stable=hold(.5,value);
    assert.ok(Math.abs(deviation(stable.median,target)-cents)<=1);
    assert.equal(hold(.6,null).median,undefined);
  }
});

test('summary keeps skipped notes separate from misses',()=>{
  const a=[4,-7,-24,16,-3].map(cents=>({cents,pitch:0}));
  assert.deepEqual(summary(a),{hits:3,median:7,missing:[],missed:[2,3],worst:2});
  a[2]=null;
  assert.deepEqual(summary(a),{hits:3,median:5.5,missing:[2],missed:[3],worst:3});
  assert.equal(summary([null,null]).median,null);
});
