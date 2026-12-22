import test from 'node:test';
import assert from 'node:assert/strict';
import {examplePair,examples} from '../components/practice/sample.ts';
import {cents,ending,hz} from '../components/tuner/pitch.ts';
import {unpack} from '../components/practice/client.ts';
import {describeChange} from '../components/practice/metrics.ts';

test('sample history uses two distinct takes per entry and no private record IDs',()=>{
  assert.equal(new Set(examples.map(item=>item.id)).size,3);
  for(const item of examples){
    assert.ok(!/^[a-f0-9-]{36}$/i.test(item.id));
    assert.equal(item.takes.length,2);
    const [one,two]=item.takes.map(unpack);
    assert.equal(one.duration+two.duration,item.seconds);
    assert.notDeepEqual(one.points,two.points);
    assert.ok(one.points.every((point,i)=>!i||point.t>one.points[i-1].t));
  }
});

test('the sample comparison matches the dates, ending pitches and improvement shown in the preview',()=>{
  assert.deepEqual(examplePair.map(p=>new Date(p.item.created).getDate()),[14,21]);
  const pitches=examplePair.map(({item,take})=>{
    const trace=unpack(item.takes[take]);
    assert.equal(trace.target,'A4');
    assert.equal(take,1);
    return ending(trace.points);
  });
  assert.deepEqual(pitches.map(p=>hz(p).toFixed(1)),['434.9','439.5']);
  const delta=pitches.map(p=>cents(p,'A4'));
  assert.deepEqual(delta,[-20,-2]);
  assert.deepEqual(describeChange(...delta),['18 cents','closer at the finish']);
});
