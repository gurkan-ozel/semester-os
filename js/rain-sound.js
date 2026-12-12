// Rain ambience for the "Yağmur" scene, ported from Ders Zamanı 1.5.4 (js/ambient.js, rain only).
// No audio files: everything is synthesised with Web Audio — soft rain that swells and eases,
// the odd drop on the glass, a little vinyl crackle, and a quiet lofi guitar arpeggio
// (Fmaj7 – Em7 – Dm7 – Cmaj7, ~72 bpm). Off by default; the choice is remembered on this device.

const PREF_KEY = 'semesteros.rainSound';
const CEIL = 0.42;
const FADE_IN = 1.6;
const FADE_OUT = 0.6;

let pref = { on: false, vol: 0.5 };
try {
  const raw = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
  if (raw && typeof raw === 'object') {
    pref.on = raw.on === true;
    if (Number.isFinite(raw.vol)) pref.vol = Math.min(1, Math.max(0, raw.vol));
  }
} catch { /* none */ }

let ctx = null;
let out = null;
let current = null; // { nodes, timers, bus }
const listeners = new Set();
const save = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(pref)); } catch { /* none */ } };
const emit = () => listeners.forEach((f) => { try { f(); } catch { /* none */ } });
const level = () => Math.max(0.0001, pref.vol * pref.vol * CEIL);

export const isOn = () => pref.on;
export const volume = () => pref.vol;
export const isPlaying = () => !!current;
export function onChange(f) { listeners.add(f); return () => listeners.delete(f); }

export function setOn(on) { pref.on = !!on; save(); if (!pref.on) stop(); emit(); }

export function setVolume(v) {
  pref.vol = Math.min(1, Math.max(0, Number(v) || 0));
  save();
  if (ctx && out && current) {
    const t = ctx.currentTime;
    out.gain.cancelScheduledValues(t);
    out.gain.setTargetAtTime(level(), t, 0.08);
  }
  emit();
}

// Must run inside a user gesture the first time (iOS).
function ensure() {
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return false;
  try {
    if (!ctx) {
      ctx = new AC();
      out = ctx.createGain();
      out.gain.value = 0.0001;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 9000;
      out.connect(lp).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return true;
  } catch { ctx = null; return false; }
}

const buffers = {};
function noiseBuffer(kind) {
  if (buffers[kind]) return buffers[kind];
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * (kind === 'crackle' ? 5.3 : 4));
  const b = ctx.createBuffer(1, len, sr);
  const d = b.getChannelData(0);
  let seed = 12345;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  if (kind === 'pink') { // Paul Kellet pink noise (soft "hiss")
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = rnd() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  } else { // sparse vinyl crackle
    const n = Math.floor((len / sr) * 9);
    for (let k = 0; k < n; k++) {
      const p = Math.floor(rnd() * (len - 200));
      const a = (0.25 + rnd() * 0.75) * (rnd() < 0.5 ? -1 : 1);
      const L = 20 + Math.floor(rnd() * 90);
      for (let j = 0; j < L; j++) d[p + j] += a * Math.exp(-j / (L / 5)) * (rnd() * 2 - 1);
    }
  }
  buffers[kind] = b;
  return b;
}

function loop(kind, rate = 1) { const s = ctx.createBufferSource(); s.buffer = noiseBuffer(kind); s.loop = true; s.playbackRate.value = rate; return s; }
function filter(type, freq, Q = 0.7) { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = Q; return f; }
function gain(v) { const g = ctx.createGain(); g.gain.value = v; return g; }
function lfo(freq, depth, target, type = 'sine') { const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; const g = gain(depth); o.connect(g).connect(target); return o; }

function rain(bus, keep, every) {
  // Rain intensity drifts between a drizzle and a shower (two slow, out-of-step LFOs).
  const rainBus = gain(0.2);
  rainBus.connect(bus);
  const r1 = loop('pink'); const r1G = gain(1);
  r1.connect(filter('highpass', 420)).connect(filter('lowpass', 4200)).connect(r1G).connect(rainBus);
  const r2 = loop('pink', 1.37); const r2G = gain(0.18);
  r2.connect(filter('bandpass', 2400, 0.6)).connect(r2G).connect(rainBus);
  const swell1 = lfo(0.029, 0.11, rainBus.gain);
  const swell2 = lfo(0.071, 0.06, rainBus.gain, 'triangle');
  const cr = loop('crackle'); const crG = gain(0.09);
  cr.connect(filter('highpass', 1400)).connect(crG).connect(bus);
  keep(r1, r2, swell1, swell2, cr);

  // The odd drop tapping the glass
  const dropBus = gain(0.12); dropBus.connect(bus);
  every(260, () => {
    if (!ctx || Math.random() > 0.35) return;
    const t = ctx.currentTime + Math.random() * 0.25;
    const o = ctx.createOscillator(); o.type = 'sine';
    const f = 1800 + Math.random() * 1600;
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.06);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25 + Math.random() * 0.35, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(g).connect(dropBus);
    o.start(t); o.stop(t + 0.12);
  });

  // Lofi guitar: quick attack, natural decay, a closing filter; steady eighth-note arpeggio
  const CH = [[174.61, 220, 261.63, 329.63], [164.81, 196, 246.94, 293.66], [146.83, 174.61, 220, 261.63], [130.81, 164.81, 196, 246.94]];
  const gtr = gain(0.34);
  const warm = filter('lowpass', 2600);
  gtr.connect(warm).connect(bus);
  const dly = ctx.createDelay(1); dly.delayTime.value = 0.23;
  const fb = gain(0.22); const wet = gain(0.18);
  warm.connect(dly); dly.connect(fb).connect(dly); dly.connect(wet).connect(bus);
  const pluck = (f, t, vel) => {
    const o1 = ctx.createOscillator(); o1.type = 'triangle'; o1.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2; o2.detune.value = 3;
    const lp = filter('lowpass', 3200, 0.8);
    lp.frequency.setValueAtTime(3200, t);
    lp.frequency.exponentialRampToValueAtTime(700, t + 0.9);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.006);
    g.gain.exponentialRampToValueAtTime(vel * 0.35, t + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    const hm = gain(0.28);
    o1.connect(lp); o2.connect(hm).connect(lp); lp.connect(g).connect(gtr);
    o1.start(t); o2.start(t); o1.stop(t + 2.3); o2.stop(t + 2.3);
  };
  const BEAT = 60 / 72;
  const PATTERN = [0, 2, 1, 3, 2, 1, 3, 2];
  let bar = 0;
  const playBar = () => {
    if (!ctx) return;
    const notes = CH[bar++ % CH.length];
    const t0 = ctx.currentTime + 0.06;
    pluck(notes[0] / 2, t0, 0.5);
    PATTERN.forEach((k, n) => {
      const swing = n % 2 ? 0.035 : 0;
      const vel = (n % 4 === 0 ? 0.42 : 0.3) * (0.9 + Math.random() * 0.2);
      pluck(notes[k] * (n >= 4 && k === 3 ? 2 : 1), t0 + (n * BEAT) / 2 + swing, vel);
    });
  };
  playBar();
  every(Math.round(BEAT * 4 * 1000), playBar);
}

/** Start the rain (call from a tap). */
export function play() {
  if (current) return true;
  if (!ensure()) return false;
  try {
    const bus = ctx.createGain();
    bus.gain.value = 1;
    bus.connect(out);
    const nodes = [];
    const timers = [];
    const keep = (...n) => { for (const x of n) if (x) { nodes.push(x); try { x.start(); } catch { /* none */ } } };
    const every = (ms, f) => timers.push(setInterval(f, ms));
    rain(bus, keep, every);
    current = { nodes, timers, bus };
    const t = ctx.currentTime;
    out.gain.cancelScheduledValues(t);
    out.gain.setValueAtTime(Math.max(0.0001, out.gain.value), t);
    out.gain.exponentialRampToValueAtTime(level(), t + FADE_IN);
    emit();
    return true;
  } catch { current = null; return false; }
}

/** Fade out and release everything. */
export function stop(immediate = false) {
  if (!current) return;
  const c = current;
  current = null;
  c.timers.forEach(clearInterval);
  const end = () => {
    for (const n of c.nodes) { try { n.stop(); } catch { /* none */ } try { n.disconnect(); } catch { /* none */ } }
    try { c.bus.disconnect(); } catch { /* none */ }
  };
  if (ctx && !immediate) {
    const t = ctx.currentTime;
    c.bus.gain.cancelScheduledValues(t);
    c.bus.gain.setValueAtTime(c.bus.gain.value, t);
    c.bus.gain.linearRampToValueAtTime(0, t + FADE_OUT);
    setTimeout(end, FADE_OUT * 1000 + 80);
  } else end();
  if (ctx && out) {
    const t = ctx.currentTime;
    out.gain.cancelScheduledValues(t);
    out.gain.setTargetAtTime(0.0001, t + (immediate ? 0 : FADE_OUT), 0.05);
  }
  emit();
}

export function debugState() {
  return { ctx: ctx ? ctx.state : null, playing: !!current, on: pref.on, vol: pref.vol };
}

/** The shared AudioContext (created on first use; resumed when possible). Used by js/sfx.js. */
export function getCtx() { return ensure() ? ctx : null; }
