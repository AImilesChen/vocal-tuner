import assert from 'node:assert/strict';
import test from 'node:test';
import {makeHoldTracker,spanText,LOW,HIGH,pitches,whiteKeys,keyCenter} from '../components/range/measurement.ts';
import {makeDetector,note,hz} from '../components/tuner/pitch.ts';

function stream(segments) {
  const tracker=makeHoldTracker();
  const accepted=new Set();
  let tick=0;
  for(const [midi,count] of segments){
    for(let i=0;i<count;i++){
      const {held}=tracker(tick++ / 40,typeof midi==='function'?midi(i):midi);
      if(held!==null)accepted.add(held);
    }
  }
  return [...accepted].sort((a,b)=>a-b);
}
test('no phantom endpoints from silence, a short pitch spike, gaps or a fast slide',()=>{
  assert.deepEqual(stream([[null,50],[46,12],[null,2],[46,14],[i=>55+.14*i,100]]),[]);
  assert.deepEqual(stream([[48,28],[83,5],[null,20],[60,40],[60,50],[36,9]]),[48,60]);
  assert.deepEqual(stream([[69,20]]),[]);
  assert.deepEqual(stream([[69,21]]),[69]);
  assert.equal(makeHoldTracker()(0,null).progress,0);
});
test('high-to-low singing, vibrato and accepted bounds',()=>{
  assert.deepEqual(stream([[76,32],[null,5],[i=>50+.28*Math.sin(i),32],[60,50]]),[50,60,76]);
  assert.deepEqual(stream([[LOW-1,40],[LOW,40],[HIGH,40],[HIGH+1,40]]),[LOW,HIGH]);
  const tracker=makeHoldTracker();
  for(let i=0;i<10;i++)tracker(i*.025,64);
  assert.equal(tracker(1,64).held,null);
});
test('microphone frequencies through the same detector at two sample rates',()=>{
  for(const rate of [44100,48000]) {
    const detect=makeDetector(4096, hz(LOW - .5));
    const segments=[33,45,64,69,91].map(m=>{
      const signal=Float32Array.from({length:4096},(_,i)=>.3*Math.sin(2*Math.PI*hz(m)*i/rate));
      return [detect(signal,rate),25];
    });
    assert.deepEqual(stream(segments).map(note),['A1','A2','E4','A4','G6']);
  }
});
test('span counts intervals, not keys',()=>{
  assert.equal(spanText(1),'1 semitone');
  assert.equal(spanText(12),'1 octave');
  assert.equal(spanText(19),'1 octave + 7 semitones');
  assert.equal(spanText(24),'2 octaves');
});

test('keyboard centers, black-key groups and octave labels from A1 through G6',()=>{
  assert.equal(pitches.length,59);
  assert.equal(whiteKeys.length,35);
  const naturals = whiteKeys.map(note).map(n=>n[0]).join('');
  assert.equal(naturals,'ABCDEFG'.repeat(5));
  assert.deepEqual(whiteKeys.filter(m=>m%12===0).map(note),['C2','C3','C4','C5','C6']);
  let column = 0;
  for (const midi of pitches) {
    const sharp = note(midi).includes('♯');
    assert.equal(keyCenter(midi), (sharp ? column : column+.5)/35);
    if (!sharp) column++;
  }
  assert.equal(keyCenter(45),7.5/35); // A2
  assert.equal(keyCenter(64),18.5/35); // E4
});

test('chart endpoints and inclusive intersections use the piano MIDI scale',async()=>{
  const {voiceRanges,overlap}=await import('../components/range/measurement.ts');
  assert.deepEqual(voiceRanges.map(([name,a,b])=>[name,note(a),note(b)]),[
    ['Bass','E2','C4'],['Baritone','G2','E4'],['Tenor','B2','G4'],
    ['Alto','F3','D5'],['Mezzo-soprano','A3','F5'],['Soprano','C4','A5']
  ]);
  assert.deepEqual(voiceRanges.map(([,a,b])=>overlap(45,64,a,b)),
    [[45,60],[45,64],[47,64],[53,64],[57,64],[60,64]]);
  assert.equal(overlap(33,39,40,60),null);
  assert.deepEqual(overlap(60,61,40,60),[60,60]);
  assert.deepEqual(overlap(46,63,43,64),[46,63]);
  assert.equal(overlap(82,91,60,81),null);
});
