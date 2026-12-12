// Cartoon animation engine: Web Animations API + SVG stroke drawing + a canvas confetti cannon.
// No libraries. Everything degrades to short fades when the phone asks for reduced motion.

import { svg, icon, PATHS, X_STROKES } from './icons.js';

const INK = '#24212d';
const FUN = ['#ff6589', '#0d9c8b', '#6a58e6', '#ffd23f', '#3576dd', '#ff8a3d'];
const SPRING = 'cubic-bezier(.34, 1.56, .64, 1)';
const OUT = 'cubic-bezier(.15, .85, .3, 1)';

const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
export const reduced = () => !!(mq && mq.matches);

const fx = () => document.getElementById('fx');
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Resolves when an animation ends, or after its planned time if the browser throttles frames,
// so the UI never waits on a stalled animation.
const done = (a) => {
  if (!a || !a.finished) return Promise.resolve();
  let ms = 1000;
  try { ms = a.effect.getComputedTiming().endTime; } catch { /* keep default */ }
  return Promise.race([a.finished.catch(() => {}), wait(ms + 60)]);
};

export function center(el) {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/**
 * iOS 18+ Safari gives a light haptic tick when a switch-style checkbox is toggled via its
 * label. Harmless no-op everywhere else. Must run inside a user gesture.
 */
export function haptic() {
  try {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    label.append(input);
    label.style.display = 'none';
    document.body.append(label);
    label.click();
    label.remove();
  } catch { /* ignore */ }
}

// ---------- small building blocks ----------

/** Squash & stretch press on a button. */
export function squash(el) {
  if (reduced()) return Promise.resolve();
  return done(el.animate([
    { transform: 'scale(1)' },
    { transform: 'scale(.8, .74) rotate(-4deg)', offset: 0.22 },
    { transform: 'scale(1.2, 1.14) rotate(3deg)', offset: 0.52 },
    { transform: 'scale(.94, 1.03) rotate(-1deg)', offset: 0.76 },
    { transform: 'scale(1)' },
  ], { duration: 560, easing: 'ease-out' }));
}

/** A hand-drawn sticker X draws itself, stroke by stroke, with a little wobble. */
export function drawX(svgEl, { delay = 0 } = {}) {
  const groups = [...svgEl.querySelectorAll('.xs')];
  if (reduced()) {
    return done(svgEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, delay }));
  }
  groups.forEach((g, i) => {
    for (const p of g.querySelectorAll('path')) {
      p.style.strokeDasharray = '1';
      p.style.strokeDashoffset = '1';
      p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
        duration: 210, delay: delay + i * 190, easing: 'cubic-bezier(.6, .05, .4, 1)', fill: 'forwards',
      }).finished.then(() => { p.style.strokeDashoffset = '0'; }).catch(() => {});
    }
  });
  return done(svgEl.animate([
    { transform: 'rotate(-16deg) scale(.55)' },
    { transform: 'rotate(-6deg) scale(.9)', offset: 0.35 },
    { transform: 'rotate(7deg) scale(1.18)', offset: 0.72 },
    { transform: 'rotate(-2deg) scale(.97)', offset: 0.88 },
    { transform: 'rotate(0) scale(1)' },
  ], { duration: 640, delay, easing: 'ease-out', fill: 'backwards' }));
}

/** The X gets rubbed out: eraser wiggle while the strokes retract (second stroke first). */
export function eraseX(svgEl) {
  if (!svgEl) return Promise.resolve();
  if (reduced()) return done(svgEl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' }));
  const groups = [...svgEl.querySelectorAll('.xs')].reverse();
  groups.forEach((g, i) => {
    for (const p of g.querySelectorAll('path')) {
      p.style.strokeDasharray = '1';
      p.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -1 }], {
        duration: 200, delay: 60 + i * 130, easing: 'ease-in', fill: 'forwards',
      });
    }
  });
  const c = center(svgEl);
  crumbs(c.x, c.y);
  return done(svgEl.animate([
    { transform: 'rotate(0)' },
    { transform: 'rotate(-12deg) translateX(-4px)', offset: 0.2 },
    { transform: 'rotate(10deg) translateX(4px)', offset: 0.4 },
    { transform: 'rotate(-8deg) translateX(-3px)', offset: 0.6 },
    { transform: 'rotate(6deg) scale(.9)', offset: 0.8 },
    { transform: 'rotate(0) scale(.6)', opacity: 0 },
  ], { duration: 460, easing: 'ease-in-out', fill: 'forwards' }));
}

/** Eraser crumbs that fall and fade. */
function crumbs(x, y) {
  const layer = fx();
  for (let i = 0; i < 9; i++) {
    const d = document.createElement('div');
    d.className = 'fx-bit';
    const s = rand(4, 8);
    Object.assign(d.style, { width: `${s}px`, height: `${s}px`, borderRadius: '40%', background: pick(['#c9c3cf', '#e8b4c0', '#b9b3bf']), border: `1.5px solid ${INK}` });
    layer.append(d);
    const dx = rand(-34, 34);
    d.animate([
      { transform: `translate(${x}px, ${y}px) scale(.4)`, opacity: 1 },
      { transform: `translate(${x + dx * 0.6}px, ${y - rand(6, 20)}px) scale(1)`, opacity: 1, offset: 0.3 },
      { transform: `translate(${x + dx}px, ${y + rand(40, 70)}px) rotate(${rand(-180, 180)}deg) scale(.8)`, opacity: 0 },
    ], { duration: rand(600, 850), delay: rand(80, 260), easing: 'cubic-bezier(.4, 0, .9, .6)', fill: 'backwards' })
      .finished.then(() => d.remove()).catch(() => d.remove());
  }
}

function doodle(kind, color, size) {
  if (kind === 'x') {
    const s = svg('svg', { viewBox: '0 0 48 48', width: size, height: size, fill: 'none', 'stroke-linecap': 'round' });
    for (const d of X_STROKES) s.append(svg('path', { d, stroke: INK, 'stroke-width': 13 }));
    for (const d of X_STROKES) s.append(svg('path', { d, stroke: color, 'stroke-width': 7 }));
    return s;
  }
  if (kind === 'squiggle') {
    const s = svg('svg', { viewBox: '0 0 48 48', width: size, height: size, fill: 'none', 'stroke-linecap': 'round' });
    s.append(svg('path', { d: PATHS.squiggle, stroke: INK, 'stroke-width': 9 }));
    s.append(svg('path', { d: PATHS.squiggle, stroke: color, 'stroke-width': 4.5 }));
    return s;
  }
  if (kind === 'dot') {
    const s = svg('svg', { viewBox: '0 0 48 48', width: size, height: size });
    s.append(svg('circle', { cx: 24, cy: 24, r: 15, fill: color, stroke: INK, 'stroke-width': 5 }));
    return s;
  }
  return icon(kind, { size, fill: color, stroke: INK, width: 4 });
}

/**
 * Cartoon impact at (x, y): ink ring, action lines and a spray of doodles.
 * opts: {color, count, spread, kinds}
 */
export function burst(x, y, opts = {}) {
  if (reduced()) return;
  const layer = fx();
  const color = opts.color || FUN[0];
  const count = opts.count ?? 12;
  const spread = opts.spread ?? 1;
  const kinds = opts.kinds || ['star', 'x', 'squiggle', 'dot', 'sparkle', 'heart'];

  // ink shock ring
  const ring = document.createElement('div');
  ring.className = 'fx-ring';
  const R = 60 * spread;
  Object.assign(ring.style, { width: `${R}px`, height: `${R}px`, borderColor: color });
  layer.append(ring);
  ring.animate([
    { transform: `translate(${x - R / 2}px, ${y - R / 2}px) scale(.3)`, opacity: 1, borderWidth: '8px' },
    { transform: `translate(${x - R / 2}px, ${y - R / 2}px) scale(2.3)`, opacity: 0, borderWidth: '1px' },
  ], { duration: 520, easing: OUT }).finished.then(() => ring.remove()).catch(() => ring.remove());

  // action lines
  const lines = 10;
  for (let i = 0; i < lines; i++) {
    const a = (i / lines) * Math.PI * 2 + rand(-0.15, 0.15);
    const l = document.createElement('div');
    l.className = 'fx-line';
    const len = rand(16, 26) * spread;
    l.style.width = `${len}px`;
    layer.append(l);
    const r0 = 48 * spread, r1 = 84 * spread;
    const deg = (a * 180) / Math.PI;
    l.animate([
      { transform: `translate(${x + Math.cos(a) * r0}px, ${y + Math.sin(a) * r0}px) rotate(${deg}deg) scaleX(0)`, opacity: 1 },
      { transform: `translate(${x + Math.cos(a) * (r0 + 10)}px, ${y + Math.sin(a) * (r0 + 10)}px) rotate(${deg}deg) scaleX(1)`, opacity: 1, offset: 0.4 },
      { transform: `translate(${x + Math.cos(a) * r1}px, ${y + Math.sin(a) * r1}px) rotate(${deg}deg) scaleX(.2)`, opacity: 0 },
    ], { duration: 420, easing: OUT }).finished.then(() => l.remove()).catch(() => l.remove());
  }

  // doodles
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rand(-0.3, 0.3);
    const size = rand(16, 28);
    const node = document.createElement('div');
    node.className = 'fx-bit';
    node.append(doodle(pick(kinds), i % 3 === 0 ? color : pick(FUN), size));
    layer.append(node);
    const d1 = rand(70, 130) * spread;
    const ex = x + Math.cos(a) * d1 - size / 2;
    const ey = y + Math.sin(a) * d1 - size / 2;
    const rot = rand(-220, 220);
    node.animate([
      { transform: `translate(${x - size / 2}px, ${y - size / 2}px) scale(0) rotate(0)`, opacity: 1 },
      { transform: `translate(${ex}px, ${ey}px) scale(1.15) rotate(${rot * 0.7}deg)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${ex}px, ${ey + rand(24, 46)}px) scale(.5) rotate(${rot}deg)`, opacity: 0 },
    ], { duration: rand(760, 980), easing: OUT }).finished.then(() => node.remove()).catch(() => node.remove());
  }
}

/** Floating "+1" label in the habit colour. */
export function plusOne(x, y, color, text = '+1') {
  if (reduced()) return;
  const n = document.createElement('div');
  n.className = 'fx-plus';
  n.textContent = text;
  n.style.setProperty('--c', color);
  fx().append(n);
  n.animate([
    { transform: `translate(${x - 16}px, ${y}px) scale(.3) rotate(-10deg)`, opacity: 0 },
    { transform: `translate(${x - 16}px, ${y - 30}px) scale(1.3) rotate(6deg)`, opacity: 1, offset: 0.3 },
    { transform: `translate(${x - 16}px, ${y - 54}px) scale(1) rotate(-3deg)`, opacity: 1, offset: 0.7 },
    { transform: `translate(${x - 16}px, ${y - 76}px) scale(.9)`, opacity: 0 },
  ], { duration: 1050, easing: 'ease-out' }).finished.then(() => n.remove()).catch(() => n.remove());
}

/**
 * Number flip: the old value tumbles away, the new one drops in with a bounce.
 * numEl already shows the new value.
 */
export function popNumber(numEl, oldText) {
  if (reduced()) return Promise.resolve();
  if (oldText != null && oldText !== numEl.textContent) {
    const ghost = numEl.cloneNode(true);
    ghost.textContent = oldText;
    Object.assign(ghost.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none' });
    numEl.parentElement.append(ghost);
    ghost.animate([
      { transform: 'translate(0, 0) rotate(0)', opacity: 1 },
      { transform: 'translate(-10px, 48px) rotate(-24deg) scale(.7)', opacity: 0 },
    ], { duration: 380, easing: 'cubic-bezier(.5, 0, .9, .5)' }).finished.then(() => ghost.remove()).catch(() => ghost.remove());
  }
  return done(numEl.animate([
    { transform: 'translateY(-70%) scale(1.6) rotate(-10deg)', opacity: 0 },
    { transform: 'translateY(8%) scale(.86, 1.12) rotate(4deg)', opacity: 1, offset: 0.5 },
    { transform: 'translateY(-4%) scale(1.08, .94) rotate(-2deg)', offset: 0.72 },
    { transform: 'translateY(0) scale(1) rotate(0)' },
  ], { duration: 640, delay: 120, easing: 'ease-out', fill: 'backwards' }));
}

/** Gentle "sad" wiggle for a number that went down. */
export function sagNumber(numEl) {
  if (reduced()) return Promise.resolve();
  return done(numEl.animate([
    { transform: 'translateY(0)' },
    { transform: 'translateY(6px) scale(.92, 1.04)', offset: 0.3 },
    { transform: 'translateY(-3px) rotate(-3deg)', offset: 0.6 },
    { transform: 'translateY(0)' },
  ], { duration: 480, easing: 'ease-out' }));
}

/** Today's link snaps onto the chain strip; the strip gives a little shake. */
export function snapLink(cell, connector, strip) {
  if (reduced()) return;
  const ring = cell && cell.querySelector('.day-ring');
  if (ring) {
    ring.animate([
      { transform: 'scale(0) rotate(-90deg)' },
      { transform: 'scale(1.35) rotate(12deg)', offset: 0.55 },
      { transform: 'scale(.9) rotate(-4deg)', offset: 0.8 },
      { transform: 'scale(1) rotate(0)' },
    ], { duration: 560, delay: 380, easing: 'ease-out', fill: 'backwards' });
  }
  if (connector) {
    connector.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1.1)', offset: 0.7 }, { transform: 'scaleX(1)' }],
      { duration: 360, delay: 300, easing: 'ease-out', fill: 'backwards' });
  }
  if (strip) {
    strip.animate([
      { transform: 'translateX(0)' }, { transform: 'translateX(-4px) rotate(-.6deg)', offset: 0.25 },
      { transform: 'translateX(3px) rotate(.4deg)', offset: 0.5 }, { transform: 'translateX(-1px)', offset: 0.75 },
      { transform: 'translateX(0)' },
    ], { duration: 380, delay: 760, easing: 'ease-out' });
  }
}

/** Card jiggle (whole card reacts to the hit). */
export function jiggle(el) {
  if (reduced()) return;
  const base = getComputedStyle(el).getPropertyValue('--tilt').trim() || '0deg';
  el.animate([
    { transform: `rotate(${base})` },
    { transform: `rotate(calc(${base} - 1.6deg)) scale(1.015)`, offset: 0.3 },
    { transform: `rotate(calc(${base} + 1.1deg))`, offset: 0.6 },
    { transform: `rotate(${base})` },
  ], { duration: 520, delay: 120, easing: 'ease-out' });
}

/** Snowflake spins in, with icy sparkles. */
export function freezeIn(btn, iconEl) {
  if (reduced()) return;
  if (iconEl) {
    iconEl.animate([
      { transform: 'rotate(-240deg) scale(0)' },
      { transform: 'rotate(25deg) scale(1.25)', offset: 0.65 },
      { transform: 'rotate(-6deg) scale(.95)', offset: 0.85 },
      { transform: 'rotate(0) scale(1)' },
    ], { duration: 780, easing: 'ease-out' });
  }
  btn.animate([{ backgroundColor: '#ffffff' }, { backgroundColor: '#dff1ff' }], { duration: 500 });
  const c = center(btn);
  burst(c.x, c.y, { color: '#8ec5ff', count: 10, spread: 0.8, kinds: ['sparkle', 'snow', 'dot'] });
}

/** Element flies to a target (used to send a broken chain to the trophy shelf). */
export function flyTo(el, target) {
  if (reduced() || !target) return done(el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: 'forwards' }));
  const a = center(el), b = center(target);
  const dx = b.x - a.x, dy = b.y - a.y;
  const anim = el.animate([
    { transform: 'none', opacity: 1 },
    { transform: `translate(${dx * 0.15}px, ${-36}px) scale(.82) rotate(-6deg)`, opacity: 1, offset: 0.3 },
    { transform: `translate(${dx}px, ${dy}px) scale(.06) rotate(28deg)`, opacity: 0.5 },
  ], { duration: 720, easing: 'cubic-bezier(.5, 0, .75, .4)', fill: 'forwards' });
  return done(anim).then(() => {
    target.animate([
      { transform: 'scale(1)' }, { transform: 'scale(1.4) rotate(-12deg)', offset: 0.4 },
      { transform: 'scale(.9) rotate(6deg)', offset: 0.7 }, { transform: 'scale(1)' },
    ], { duration: 520, easing: 'ease-out' });
    const c = center(target);
    burst(c.x, c.y, { count: 6, spread: 0.5, kinds: ['star', 'sparkle'], color: '#ffd23f' });
  });
}

/** Little celebration on the header logo when everything for today is done. */
export function happyLogo(el) {
  if (reduced() || !el) return;
  el.animate([
    { transform: 'rotate(0) scale(1)' },
    { transform: 'rotate(-20deg) scale(1.25)', offset: 0.25 },
    { transform: 'rotate(380deg) scale(1.1)', offset: 0.7 },
    { transform: 'rotate(360deg) scale(1)' },
  ], { duration: 900, delay: 500, easing: 'ease-in-out' });
  setTimeout(() => {
    const c = center(el);
    burst(c.x, c.y, { count: 10, spread: 0.8, color: '#ff6589' });
  }, 900);
}

export function entrance(nodes) {
  if (reduced()) return;
  nodes.forEach((n, i) => n.animate([
    { transform: 'translateY(26px) scale(.94) rotate(-2deg)', opacity: 0 },
    { transform: 'none', opacity: 1 },
  ], { duration: 520, delay: 40 + i * 70, easing: SPRING, fill: 'backwards' }));
}

// ---------- milestone celebration ----------

function badgePath(cx, cy, r, bumps) {
  let d = '';
  for (let i = 0; i <= bumps; i++) {
    const a = (i / bumps) * Math.PI * 2 - Math.PI / 2;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (i === 0) { d += `M${x.toFixed(1)} ${y.toFixed(1)}`; continue; }
    const am = a - Math.PI / bumps;
    const qx = cx + Math.cos(am) * r * 1.13, qy = cy + Math.sin(am) * r * 1.13;
    d += ` Q${qx.toFixed(1)} ${qy.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return d + 'Z';
}

function raysSvg(color) {
  const s = svg('svg', { viewBox: '-450 -450 900 900', class: 'ms-rays', 'aria-hidden': 'true' });
  const n = 18;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 0.5) / n) * Math.PI * 2;
    s.append(svg('path', {
      d: `M0 0 L${Math.cos(a0) * 450} ${Math.sin(a0) * 450} L${Math.cos(a1) * 450} ${Math.sin(a1) * 450}Z`,
      fill: i % 2 ? color : '#ffd23f', opacity: i % 2 ? 0.28 : 0.45,
    }));
  }
  return s;
}

function garlandSvg(color) {
  const W = 380, n = 11;
  const s = svg('svg', { viewBox: `0 0 ${W} 80`, width: W, height: 80, 'aria-hidden': 'true', fill: 'none' });
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const x = 18 + t * (W - 36);
    const y = 14 + Math.sin(Math.PI * t) * 46;
    const ang = Math.cos(Math.PI * t) * -28;
    const vertical = i % 2 === 1;
    const g = svg('g', { transform: `translate(${x} ${y}) rotate(${ang})` });
    const rx = vertical ? 7 : 17, ry = vertical ? 13 : 9;
    g.append(svg('ellipse', { rx, ry, stroke: INK, 'stroke-width': 8 }));
    g.append(svg('ellipse', { rx, ry, stroke: i % 3 === 0 ? '#ffd23f' : color, 'stroke-width': 3.5 }));
    s.append(g);
  }
  return s;
}

function badgeSvg(color) {
  const s = svg('svg', { viewBox: '0 0 250 250', class: 'ms-badge', 'aria-hidden': 'true' });
  s.append(svg('path', { d: badgePath(131, 131, 104, 22), fill: INK }));
  s.append(svg('path', { d: badgePath(125, 125, 104, 22), fill: '#ffd23f', stroke: INK, 'stroke-width': 5, 'stroke-linejoin': 'round' }));
  s.append(svg('circle', { cx: 125, cy: 125, r: 80, fill: color, stroke: INK, 'stroke-width': 5 }));
  s.append(svg('path', { d: 'M70 98 A62 62 0 0 1 120 60', stroke: '#fff', 'stroke-width': 7, 'stroke-linecap': 'round', fill: 'none', opacity: 0.55 }));
  for (const [x, y, sc] of [[30, 40, 0.7], [214, 52, 0.55], [222, 196, 0.75], [26, 200, 0.5]]) {
    s.append(svg('path', { d: PATHS.sparkle, transform: `translate(${x - 24 * sc} ${y - 24 * sc}) scale(${sc})`, fill: '#fff', stroke: INK, 'stroke-width': 4, 'stroke-linejoin': 'round', class: 'ms-spark' }));
  }
  return s;
}

/** Physics confetti on a canvas: doodle shapes with ink outlines, flutter and gravity. */
function confetti(canvas, color) {
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = canvas.clientWidth, H = canvas.clientHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.scale(dpr, dpr);
  const shapes = {
    star: new Path2D(PATHS.star), heart: new Path2D(PATHS.heart), sparkle: new Path2D(PATHS.sparkle),
    x0: new Path2D(X_STROKES[0]), x1: new Path2D(X_STROKES[1]), squiggle: new Path2D(PATHS.squiggle),
  };
  const colors = [color, ...FUN];
  const kinds = ['star', 'heart', 'sparkle', 'x', 'x', 'squiggle', 'dot', 'rect'];
  const parts = [];
  const k = Math.max(0.8, H / 800);
  const spawn = (n, from) => {
    for (let i = 0; i < n; i++) {
      let x, y, vx, vy;
      if (from === 'left' || from === 'right') {
        const left = from === 'left';
        x = left ? -10 : W + 10; y = H * rand(0.72, 0.9);
        const ang = (left ? -1 : -1) * rand(52, 78) * (Math.PI / 180);
        const sp = rand(14, 23) * k;
        vx = Math.cos(ang) * sp * (left ? 1 : -1); vy = Math.sin(ang) * sp;
      } else {
        x = rand(0, W); y = rand(-60, -10); vx = rand(-1.5, 1.5); vy = rand(1, 4);
      }
      parts.push({
        x, y, vx, vy, kind: pick(kinds), color: pick(colors), size: rand(14, 26),
        rot: rand(0, Math.PI * 2), vr: rand(-0.18, 0.18), flip: rand(0, Math.PI * 2), vflip: rand(0.08, 0.2),
        sway: rand(0.6, 1.6), phase: rand(0, 6),
      });
    }
  };
  const draw = (p) => {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    const sx = Math.cos(p.flip);
    const s = p.size / 48;
    ctx.scale(s * (Math.abs(sx) < 0.15 ? 0.15 * Math.sign(sx || 1) : sx), s);
    ctx.translate(-24, -24);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = INK;
    if (p.kind === 'x') {
      ctx.lineWidth = 14; ctx.stroke(shapes.x0); ctx.stroke(shapes.x1);
      ctx.strokeStyle = p.color; ctx.lineWidth = 7.5; ctx.stroke(shapes.x0); ctx.stroke(shapes.x1);
    } else if (p.kind === 'squiggle') {
      ctx.lineWidth = 10; ctx.stroke(shapes.squiggle);
      ctx.strokeStyle = p.color; ctx.lineWidth = 5; ctx.stroke(shapes.squiggle);
    } else if (p.kind === 'dot') {
      ctx.beginPath(); ctx.arc(24, 24, 14, 0, Math.PI * 2);
      ctx.fillStyle = p.color; ctx.fill(); ctx.lineWidth = 5; ctx.stroke();
    } else if (p.kind === 'rect') {
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(10, 16, 28, 16, 5) : ctx.rect(10, 16, 28, 16);
      ctx.fillStyle = p.color; ctx.fill(); ctx.lineWidth = 5; ctx.stroke();
    } else {
      ctx.fillStyle = p.color; ctx.fill(shapes[p.kind]); ctx.lineWidth = 4.5; ctx.stroke(shapes[p.kind]);
    }
    ctx.restore();
  };
  let last = performance.now();
  let start = last;
  let raf = 0;
  let stopped = false;
  const schedule = [[300, 34, 'left'], [300, 34, 'right'], [850, 22, 'left'], [850, 22, 'right'], [1100, 40, 'top'], [1900, 24, 'top']];
  const frame = (now) => {
    if (stopped) return;
    const dt = Math.min(2.5, (now - last) / 16.667);
    last = now;
    const t = now - start;
    while (schedule.length && t >= schedule[0][0]) { const [, n, f] = schedule.shift(); spawn(n, f); }
    ctx.clearRect(0, 0, W, H);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.vy += 0.34 * dt * k;
      p.vx *= Math.pow(0.985, dt); p.vy *= Math.pow(0.985, dt);
      if (p.vy > 3.2 * k) p.vy = 3.2 * k + (p.vy - 3.2 * k) * 0.9; // terminal-ish: flutter down
      p.phase += 0.08 * dt;
      p.x += (p.vx + Math.sin(p.phase) * p.sway * (p.vy > 0 ? 1 : 0.2)) * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt; p.flip += p.vflip * dt;
      if (p.y > H + 60) { parts.splice(i, 1); continue; }
      draw(p);
    }
    if (parts.length || schedule.length) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => { stopped = true; cancelAnimationFrame(raf); };
}

function countUp(el, to, duration) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      const e = 1 - Math.pow(1 - p, 3);
      el.textContent = String(Math.round(to * e));
      if (p < 1) requestAnimationFrame(step); else resolve();
    };
    requestAnimationFrame(step);
  });
}

/**
 * Full-screen milestone party. Resolves when dismissed.
 * {n, color, unit, title, sub}
 */
export function milestone({ n, color, unit, title, sub }) {
  return new Promise((resolve) => {
    const rm = reduced();
    const ov = document.createElement('div');
    ov.className = 'ms-overlay';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-label', `${title} ${sub}`);
    ov.style.setProperty('--c', color);

    const rays = raysSvg(color);
    const garland = document.createElement('div');
    garland.className = 'ms-garland';
    garland.append(garlandSvg(color));

    const wrap = document.createElement('div');
    wrap.className = 'ms-badge-wrap';
    const float = document.createElement('div');
    float.className = 'ms-badge-float';
    const badge = badgeSvg(color);
    const num = document.createElement('div');
    num.className = 'ms-num';
    const v = document.createElement('span');
    v.className = 'v';
    v.textContent = rm ? String(n) : '0';
    const u = document.createElement('span');
    u.className = 'u';
    u.textContent = unit;
    num.append(v, u);
    float.append(badge, num);
    wrap.append(float);

    const h = document.createElement('h2');
    h.className = 'ms-title';
    const chars = [...title].map((c) => {
      const s = document.createElement('span');
      s.className = 'ch';
      s.textContent = c === ' ' ? ' ' : c;
      h.append(s);
      return s;
    });
    const p = document.createElement('p');
    p.className = 'ms-sub';
    p.textContent = sub;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'primary-btn ms-btn';
    btn.textContent = 'Keep going!';

    const canvas = document.createElement('canvas');
    canvas.className = 'ms-canvas';
    ov.append(rays, garland, wrap, h, p, btn, canvas);
    document.body.append(ov);

    let stopConfetti = () => {};
    let canClose = false;
    const close = () => {
      if (!canClose) return;
      canClose = false;
      // Let taps through at once and hand control back; the fade is only cosmetic.
      ov.style.pointerEvents = 'none';
      resolve();
      const ms = rm ? 120 : 280;
      ov.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.06)' }],
        { duration: ms, easing: 'ease-in', fill: 'forwards' });
      setTimeout(() => { stopConfetti(); ov.remove(); }, ms + 40);
    };
    btn.addEventListener('click', (e) => { e.stopPropagation(); canClose = true; close(); });
    ov.addEventListener('click', close);
    setTimeout(() => { canClose = true; }, rm ? 200 : 1300);
    btn.focus({ preventScroll: true });

    if (rm) {
      ov.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
      return;
    }

    ov.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
    rays.animate([{ transform: 'scale(.2) rotate(-40deg)', opacity: 0 }, { transform: 'scale(1) rotate(0)', opacity: 0.5 }],
      { duration: 900, easing: OUT, composite: 'add' });
    garland.animate([
      { transform: 'translateY(-130px) rotate(0)' },
      { transform: 'translateY(8px) rotate(5deg)', offset: 0.45 },
      { transform: 'translateY(-2px) rotate(-4deg)', offset: 0.65 },
      { transform: 'translateY(0) rotate(2deg)', offset: 0.82 },
      { transform: 'translateY(0) rotate(0)' },
    ], { duration: 1500, delay: 500, easing: 'ease-out', fill: 'backwards' });
    wrap.animate([
      { transform: 'scale(0) rotate(-35deg)' },
      { transform: 'scale(1.28) rotate(10deg)', offset: 0.45 },
      { transform: 'scale(.9) rotate(-5deg)', offset: 0.65 },
      { transform: 'scale(1.06) rotate(2deg)', offset: 0.82 },
      { transform: 'scale(1) rotate(0)' },
    ], { duration: 1000, delay: 120, easing: 'ease-out', fill: 'backwards' });
    badge.querySelectorAll('.ms-spark').forEach((s, i) => s.animate([
      { transform: 'scale(0)', transformOrigin: 'center', transformBox: 'fill-box' },
      { transform: 'scale(1.5) rotate(30deg)', transformOrigin: 'center', transformBox: 'fill-box', offset: 0.6 },
      { transform: 'scale(1)', transformOrigin: 'center', transformBox: 'fill-box' },
    ], { duration: 600, delay: 700 + i * 120, easing: 'ease-out', fill: 'backwards' }));

    setTimeout(() => {
      const c = center(wrap);
      burst(c.x, c.y, { color, count: 18, spread: 1.7 });
    }, 520);
    setTimeout(() => {
      countUp(v, n, Math.min(1100, 500 + n * 12)).then(() => {
        v.animate([
          { transform: 'scale(1)' }, { transform: 'scale(1.35) rotate(-6deg)', offset: 0.4 },
          { transform: 'scale(.92) rotate(3deg)', offset: 0.7 }, { transform: 'scale(1)' },
        ], { duration: 520, easing: 'ease-out' });
      });
    }, 380);
    chars.forEach((s, i) => s.animate([
      { transform: `translateY(46px) scale(0) rotate(${rand(-40, 40)}deg)`, opacity: 0 },
      { transform: 'translateY(-10px) scale(1.25) rotate(0)', opacity: 1, offset: 0.6 },
      { transform: 'translateY(0) scale(1)', opacity: 1 },
    ], { duration: 560, delay: 650 + i * 42, easing: 'ease-out', fill: 'backwards' }));
    p.animate([{ transform: 'translateY(14px)', opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 500, delay: 1000 + chars.length * 30, easing: OUT, fill: 'backwards' });
    btn.animate([
      { transform: 'scale(0) rotate(-8deg)', opacity: 0 },
      { transform: 'scale(1.12) rotate(3deg)', opacity: 1, offset: 0.6 },
      { transform: 'scale(1)', opacity: 1 },
    ], { duration: 520, delay: 1350 + chars.length * 30, easing: 'ease-out', fill: 'backwards' });

    stopConfetti = confetti(canvas, color);
  });
}

export { wait };
