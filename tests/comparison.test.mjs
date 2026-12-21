import assert from 'node:assert/strict';
import test from 'node:test';
import {compactDates,describeChange,chartRange} from '../components/practice/metrics.ts';

test('compare absolute deviations, not direction or whole-take scores',()=>{
  assert.deepEqual(describeChange(-20,0),['20 cents','closer at the finish']);
  assert.deepEqual(describeChange(-5,5),['Same deviation','at the finish']);
  assert.deepEqual(describeChange(0,-1),['1 cent','farther from target at the finish']);
  assert.deepEqual(describeChange(40,-21),['19 cents','closer at the finish']);
});
test('plot does not crop extremes and date labels distinguish different years',()=>{
  assert.equal(chartRange(20),40);
  for(const peak of [0,41,260,1975,4902])assert.ok(chartRange(peak)>=peak);
  const start=+new Date(2025,11,14),end=+new Date(2026,11,14);
  assert.deepEqual(compactDates(start,end).labels,['Dec 14, 2025','Dec 14, 2026']);
  assert.equal(compactDates(end,+new Date(2026,11,21)).range,'Dec 14 – 21, 2026');
});
