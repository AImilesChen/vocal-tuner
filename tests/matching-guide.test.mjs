import test from 'node:test';
import assert from 'node:assert/strict';
import {chartLimit,rankedNotes,exampleRound,examples,exercises} from '../components/matching/guideData.ts';
import {summary,deviation} from '../components/matching/round.ts';
import {note,hz} from '../components/tuner/pitch.ts';

test('pitch examples are consistent with the five-note score and reference tone',()=>{
  assert.deepEqual(examples.map(a=>a.cents),[-24,4,23]);
  assert.deepEqual(examples.map(a=>Number(hz(a.pitch).toFixed(1))),[217,220.5,223]);
  const {answers,notes}=exampleRound;
  assert.deepEqual(answers.map((a,i)=>deviation(a.pitch,notes[i])),[4,-7,-24,16,-3]);
  assert.equal(summary(answers).median,7);
  assert.equal(summary(answers).hits,3);
  assert.deepEqual(rankedNotes(answers).slice(0,2).map(i=>note(notes[i])),['A3','D4']);
});

test('review ignores gaps and reorders the suggested practice after retries',()=>{
  const a=exampleRound.answers.slice();
  a[2]=null;
  assert.deepEqual(rankedNotes(a),[3,1,0,4]);
  a[3]={pitch:62,cents:0};
  assert.deepEqual(rankedNotes(a),[1,0,4,3]);
  assert.deepEqual(rankedNotes([null,null]),[]);
  assert.equal(chartLimit(a),30);
  for(const cents of [-5799,-1200,-51,31,50,100,1201,2400]){
    assert.ok(chartLimit([null,{cents,pitch:60}])>=Math.abs(cents));
  }
});

test('playback keys follow the labeled intervals in order',()=>{
  assert.deepEqual(exercises.map(e=>e.notes.map(note)),[['A3'],['G3','A3'],['G3','A3','B3']]);
});
