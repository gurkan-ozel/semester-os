// Tiny cartoon sound effects, synthesised with Web Audio (no files, works offline).
// Shares the AudioContext with the rain (js/rain-sound.js) but has its own output gain, so it
// plays whether the rain is on or off. On by default and quiet; the choice is per device.
// iPhones in silent mode usually mute Web Audio: the haptics still fire.

import { getCtx } from './rain-sound.js';

const PREF_KEY = 'semesteros.sfx';
const CEIL = 0.7;
export const NAMES = ['tap', 'tick', 'untick', 'start', 'pause', 'stop', 'coin', 'fanfare', 'oops', 'meow', 'purr'];

const pref = { on: true, vol: 0.4 };
try {
  const raw = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
  if (raw && typeof raw === 'object') {
    if (typeof raw.on === 'boolean') pref.on = raw.on;
    if (Number.isFinite(raw.vol)) pref.vol = Math.min(1, Math.max(0, raw.vol));
  }
} catch { /* none */ }

const save = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(pref)); } catch { /* none */ } };
const level = () => Math.max(0.0001, pref.vol * pref.vol * CEIL);

export const isOn = () => pref.on;
export const volume = () => pref.vol;
export function setOn(on) { pref.on = !!on; save(); }
export function setVolume(v) { pref.vol = Math.min(1, Math.max(0, Number(v) || 0)); save(); if (bus) bus.gain.value = level(); }

let bus = null;
let noiseBuf = null;
let lastSpecific = 0;
const log = []; // the last sounds asked for (for debugState and tests)

function output(c) {
  if (!bus || bus.context !== c) {
    bus = c.createGain();
    bus.connect(c.destination);
    noiseBuf = null;
  }
  bus.gain.value = level();
  return bus;
}

function noise(c) {
  if (noiseBuf) return noiseBuf;
  const len = Math.floor(c.sampleRate * 0.4);
  noiseBuf = c.createBuffer(1, len, c.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

/** One soft note with a quick attack and an exponential tail. */
function tone(c, out, t, f, dur, { type = 'sine', vol = 0.5, to = null, attack = 0.006 } = {}) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
  return o;
}

/** A filtered noise puff (clicks, scratches, pops). */
function puff(c, out, t, dur, { freq = 2000, to = null, q = 1.2, vol = 0.3, type = 'bandpass' } = {}) {
  const s = c.createBufferSource();
  s.buffer = noise(c);
  const f = c.createBiquadFilter();
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 0.2);
  s.stop(t + dur + 0.02);
}

const C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5;

const SOUNDS = {
  tap(c, o, t) { // soft wooden click
    puff(c, o, t, 0.035, { freq: 1700, q: 4, vol: 0.35 });
    tone(c, o, t, 820, 0.06, { vol: 0.18, to: 560 });
  },
  tick(c, o, t) { // marker scratch, then a pop
    puff(c, o, t, 0.09, { freq: 3800, to: 1400, q: 2.5, vol: 0.28 });
    puff(c, o, t + 0.1, 0.06, { freq: 2600, to: 900, q: 3, vol: 0.22 });
    tone(c, o, t + 0.17, 520, 0.12, { vol: 0.42, to: 1180 });
  },
  untick(c, o, t) { // low reverse blip
    tone(c, o, t, 620, 0.16, { type: 'triangle', vol: 0.3, to: 240, attack: 0.02 });
  },
  start(c, o, t) { // rising two-note chime
    tone(c, o, t, C5, 0.22, { type: 'triangle', vol: 0.36 });
    tone(c, o, t + 0.11, G5, 0.42, { type: 'triangle', vol: 0.36 });
    tone(c, o, t + 0.11, G5 * 2, 0.3, { vol: 0.06 });
  },
  pause(c, o, t) { // single soft note
    tone(c, o, t, 587.33, 0.36, { type: 'triangle', vol: 0.3 });
  },
  stop(c, o, t) { // falling two-note chime
    tone(c, o, t, G5, 0.22, { type: 'triangle', vol: 0.34 });
    tone(c, o, t + 0.12, C5, 0.45, { type: 'triangle', vol: 0.34 });
  },
  coin(c, o, t) { // bright double ding
    tone(c, o, t, 987.77, 0.09, { type: 'square', vol: 0.08 });
    tone(c, o, t, 987.77, 0.1, { vol: 0.25 });
    tone(c, o, t + 0.08, 1318.5, 0.38, { vol: 0.3 });
    tone(c, o, t + 0.08, 1318.5, 0.2, { type: 'square', vol: 0.06 });
  },
  fanfare(c, o, t) { // 4-note arpeggio + sparkle
    [C5, E5, G5, C6].forEach((f, i) => {
      const last = i === 3;
      tone(c, o, t + i * 0.09, f, last ? 0.55 : 0.2, { type: 'triangle', vol: last ? 0.36 : 0.3 });
      tone(c, o, t + i * 0.09, f * 2, last ? 0.4 : 0.12, { vol: 0.05 });
    });
    for (let i = 0; i < 6; i++) tone(c, o, t + 0.36 + i * 0.045, 2200 + Math.random() * 1800, 0.12, { vol: 0.07 });
  },
  meow(c, o, t) { // a short "mew": a buzzy voice through two vowel-ish formants, pitch up then down
    const k = 0.9 + Math.random() * 0.22; // a slightly different cat every time
    const dur = 0.42 + Math.random() * 0.1;
    const v = c.createOscillator();
    v.type = 'sawtooth';
    v.frequency.setValueAtTime(560 * k, t);
    v.frequency.exponentialRampToValueAtTime(820 * k, t + dur * 0.35);
    v.frequency.exponentialRampToValueAtTime(470 * k, t + dur);
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.5, t + 0.04);
    env.gain.setValueAtTime(0.5, t + dur * 0.6);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    v.connect(env);
    // "m-ee-ow": the first formant opens from a closed "m" and rounds off at the end
    [[1, 'f1', 0.9], [2, 'f2', 0.45]].forEach(([, , vol], i) => {
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass'; bp.Q.value = i ? 9 : 6;
      const base = i ? 2600 * k : 1000 * k;
      bp.frequency.setValueAtTime(base * 0.55, t);
      bp.frequency.exponentialRampToValueAtTime(base * 1.1, t + dur * 0.3);
      bp.frequency.exponentialRampToValueAtTime(base * 0.7, t + dur);
      const g = c.createGain(); g.gain.value = vol * 2.2;
      env.connect(bp).connect(g).connect(o);
    });
    v.start(t); v.stop(t + dur + 0.05);
  },
  purr(c, o, t) { // a low rumble that throbs about 25 times a second
    const dur = 1.3;
    const v = c.createOscillator();
    v.type = 'sawtooth'; v.frequency.value = 48 + Math.random() * 8;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
    const am = c.createGain(); am.gain.value = 0.5; // 0.5 ± 0.5: throbs between silence and full
    const lfo = c.createOscillator(); lfo.frequency.value = 24;
    const depth = c.createGain(); depth.gain.value = 0.5;
    lfo.connect(depth).connect(am.gain);
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.9, t + 0.25);
    env.gain.setValueAtTime(0.9, t + dur - 0.35);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    v.connect(lp).connect(am).connect(env).connect(o);
    v.start(t); lfo.start(t); v.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
  },
  oops(c, o, t) { // gentle low wobble
    const osc = tone(c, o, t, 260, 0.42, { type: 'triangle', vol: 0.32, to: 170, attack: 0.02 });
    const lfo = c.createOscillator();
    const depth = c.createGain();
    lfo.frequency.value = 9; depth.gain.value = 18;
    lfo.connect(depth).connect(osc.frequency);
    lfo.start(t); lfo.stop(t + 0.45);
  },
};

function render(c, name) {
  try { SOUNDS[name](c, output(c), c.currentTime + 0.01); } catch (e) { console.error(e); }
}

/** Plays a sound. Safe anywhere: without a recent tap (iOS/Chrome rules) it just stays quiet. */
export function play(name, { generic = false } = {}) {
  if (!SOUNDS[name]) return;
  if (!generic) lastSpecific = performance.now();
  log.push({ name, at: Date.now(), on: pref.on });
  if (log.length > 40) log.shift();
  if (!pref.on || pref.vol <= 0) return;
  const c = getCtx();
  if (!c) return;
  if (c.state === 'running') { render(c, name); return; }
  // Not running yet: resume (works inside a tap). If it only resumes much later, the moment
  // has passed, so drop the sound instead of playing it late.
  const t0 = performance.now();
  c.resume().then(() => { if (performance.now() - t0 < 300 && c.state === 'running') render(c, name); }).catch(() => {});
}

/** The quiet tap for any button, unless that tap already made its own sound. Real clicks only
 * (haptic() clicks a hidden switch in code, which must stay silent). */
export function tapFor(e) {
  const target = e && e.target;
  if (!e || !e.isTrusted || performance.now() - lastSpecific < 250) return;
  if (!target || !target.closest || !target.closest('button, select, input[type="checkbox"], input[type="range"]')) return;
  play('tap', { generic: true });
}

export function debugState() {
  const c = bus ? bus.context : null;
  return { on: pref.on, vol: pref.vol, ctx: c ? c.state : null, gain: bus ? +bus.gain.value.toFixed(4) : null, last: log.slice(-12).map((x) => x.name), log: log.slice() };
}

export function clearLog() { log.length = 0; }
