export const LOW = 33;  // A1
export const HIGH = 91; // G6
export const HOLD = 0.5;
export const pitches = Array.from({length: HIGH - LOW + 1}, (_, i) => LOW + i);

// Natural keys occupy equal columns. A sharp sits on the boundary after
// its natural, so a linear semitone scale would misplace both markers.
const blackClasses = new Set([1, 3, 6, 8, 10]);
export const whiteKeys = pitches.filter(m => !blackClasses.has(m % 12));
export function keyCenter(midi: number) {
  const black = blackClasses.has(midi % 12);
  const column = whiteKeys.indexOf(black ? midi - 1 : midi);
  return (column + (black ? 1 : .5)) / whiteKeys.length;
}

export function spanText(distance: number) {
  const octaves = Math.floor(distance / 12);
  const steps = distance % 12;
  return [
    octaves ? octaves + (octaves === 1 ? ' octave' : ' octaves') : '',
    steps ? steps + (steps === 1 ? ' semitone' : ' semitones') : ''
  ].filter(Boolean).join(' + ');
}

// A rolling half-second of voiced samples. A discontinuity or a pitch jump
// starts a fresh candidate. A single bad frame can never extend the range.
export function makeHoldTracker() {
  let samples: { time: number; pitch: number }[] = [];
  let locked: number | null = null;
  return (time: number, pitch: number | null): {progress:number; held:number|null; median?:number} => {
    const previous = samples.at(-1);
    if (previous && (time <= previous.time || time - previous.time > 0.12)) {
      samples = [];
      locked = null;
    }
    if (pitch === null || !Number.isFinite(pitch) || pitch < LOW - 0.49 || pitch > HIGH + 0.49) {
      samples = [];
      locked = null;
      return { progress: 0, held: null };
    }
    if (samples.length && Math.abs(samples[0].pitch - pitch) > 1.05) {
      samples = [];
      locked = null;
    }
    samples.push({ time, pitch });
    while (samples.length > 1 && time - samples[1].time >= HOLD) samples.shift();
    const progress = Math.min(1, (time - samples[0].time) / HOLD);
    if (progress < 1 || samples.length < 7) return { progress, held: null };
    const sorted = samples.map(s => s.pitch).sort((a,b) => a-b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const spread = sorted[Math.floor(sorted.length * .9)] - sorted[Math.floor(sorted.length * .1)];
    if (spread > .8) return { progress: 0, held: null };
    // Avoid adding two adjacent notes when a sustained pitch straddles a boundary.
    if (locked === null || Math.abs(median - locked) > .65) locked = Math.round(median);
    return { progress: 1, held: locked, median };
  };
}

// Yale Library's cataloging ranges, transcribed as MIDI endpoints.
export const voiceRanges = [
  ['Bass', 40, 60], ['Baritone', 43, 64], ['Tenor', 47, 67],
  ['Alto', 53, 74], ['Mezzo-soprano', 57, 77], ['Soprano', 60, 81],
] as const;

export function overlap(low: number, high: number, start: number, end: number) {
  const from = Math.max(low, start), to = Math.min(high, end);
  return from <= to ? [from, to] as const : null;
}
