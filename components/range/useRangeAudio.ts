'use client';
import { useEffect, useRef, useState } from 'react';
import { hz, makeDetector } from '../tuner/pitch';
import { LOW, makeHoldTracker } from './measurement';
import { track } from '@/lib/shipsite-events';
import { trackVocalAction } from '@/lib/vocal-analytics';

type Session = { ctx?: AudioContext; stream?: MediaStream; timer?: ReturnType<typeof setInterval> };
type Phase = 'idle' | 'request' | 'listening' | 'finished' | 'error';
const empty = {pitch: null as number | null, progress: 0};

export function useRangeAudio() {
  const session = useRef<Session>({});
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState('');
  const [live, setLive] = useState(empty);
  const [notes, setNotes] = useState<number[]>([]);
  const [playing, setPlaying] = useState<number | null>(null);

  function release() {
    const old = session.current;
    session.current = {};
    clearInterval(old.timer);
    old.stream?.getTracks().forEach(t => { t.onended = null; t.stop(); });
    if (old.ctx && old.ctx.state !== 'closed') void old.ctx.close().catch(() => {});
  }
  function stop(next: Phase = 'finished') {
    release();
    setPlaying(null);
    setLive(empty);
    setError('');
    setPhase(next);
  }
  function fail(message: string) {
    stop('error');
    setError(message);
  }
  useEffect(() => {
    const leave = () => stop('idle');
    const onHidden = () => { if (document.hidden) leave(); };
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      release();
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, []);

  async function listen() {
    trackVocalAction('mic_click', 'vocal-range-test', 'microphone');
    stop('request');
    const s: Session = {};
    session.current = s;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        trackVocalAction('mic_error', 'vocal-range-test', 'microphone');
        fail('No microphone access in this browser. Try manual mode.');
        return;
      }
      const ctx = s.ctx = new AudioContext();
      await ctx.resume();
      if (session.current !== s) return;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {echoCancellation:false, noiseSuppression:false, autoGainControl:false}
      });
      if (session.current !== s) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      s.stream = stream;
      stream.getAudioTracks()[0].onended = () => {
        if (session.current === s) fail('Microphone disconnected. Reconnect it and try again.');
      };
      const analyser = ctx.createAnalyser();
      analyser.fftSize = ctx.sampleRate > 50000 ? 8192 : 4096;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Float32Array(analyser.fftSize);
      const detect = makeDetector(data.length, hz(LOW - .5));
      const measure = makeHoldTracker();
      const found = new Set(notes);
      let detected = false;
      let previousPaint = -1;
      setPhase('listening');
      trackVocalAction('mic_ready', 'vocal-range-test', 'microphone');
      track('task_start', {tool:'vocal-range-test',source:'microphone'});
      s.timer = setInterval(() => {
        if (session.current !== s) return;
        analyser.getFloatTimeDomainData(data);
        const pitch = detect(data, ctx.sampleRate);
        if (pitch !== null && !detected) {
          detected = true;
          trackVocalAction('pitch_detected', 'vocal-range-test', 'microphone');
        }
        const time = ctx.currentTime;
        const {progress, held} = measure(time, pitch);
        if (held !== null && !found.has(held)) {
          found.add(held);
          setNotes([...found].sort((a,b) => a-b));
          if (found.size === 2) {
            track('task_complete', {tool:'vocal-range-test',source:'microphone'});
            trackVocalAction('range_complete', 'vocal-range-test', 'microphone');
          }
        }
        if (time - previousPaint >= .065) {
          setLive({pitch, progress});
          previousPaint = time;
        }
      }, 25);
    } catch (e) {
      if (session.current !== s) return;
      trackVocalAction('mic_error', 'vocal-range-test', 'microphone');
      const name = (e as Error).name;
      fail(name === 'NotAllowedError' ? 'Microphone blocked. Allow access in site settings or try manual mode.'
        : name === 'NotFoundError' ? 'No microphone found. Connect a mic or try manual mode.'
        : 'Could not start the microphone. Close other recording apps and retry.');
    }
  }

  async function play(midi: number) {
    const again = playing === midi;
    stop('idle');
    if (again) return;
    const s: Session = {};
    session.current = s;
    try {
      const ctx = s.ctx = new AudioContext();
      await ctx.resume();
      if (session.current !== s) return;
      const source = ctx.createOscillator();
      const volume = ctx.createGain();
      const start = ctx.currentTime;
      source.frequency.value = hz(midi);
      volume.gain.setValueAtTime(0, start);
      volume.gain.linearRampToValueAtTime(.1, start + .04);
      volume.gain.linearRampToValueAtTime(0, start + 1.5);
      source.connect(volume).connect(ctx.destination);
      source.onended = () => { if (session.current === s) stop('idle'); };
      source.start();
      source.stop(start + 1.5);
      setPlaying(midi);
    } catch {
      if (session.current === s) fail('Playback unavailable. Check your audio output and retry.');
    }
  }
  return {phase,error,live,notes,playing,listen,stop,play,setNotes};
}
