// "Yağmur" (rain) focus scene, 1.3: drawn in the app's Cozy Cartoon language with painterly
// brushwork: thick ink outlines, flat pastel fills, swirling dabbed sky strokes, short slanted
// rain dashes, dashed halos around the sun/moon and the lamp, hatched walls and buildings.
// The sun and moon follow the real clock (day, dusk, night) and the city's windows light up one
// by one as today's study time fills the daily goal.
// Plain SVG built with createElementNS; motion is CSS transform/opacity only (styles.css → .scn).
// update(d): d = { now, progress 0…1, color (active course), colors (today's courses) }.

const NS = 'http://www.w3.org/2000/svg';
const INK = '#24212d';
let uid = 0;

// s("rect", { x: 1, cls: "a" }, parent)
function s(tag, attrs = {}, parent) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null) continue;
    if (k === 'cls') n.setAttribute('class', v);
    else if (k === 'delay') n.style.animationDelay = v;
    else n.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(n);
  return n;
}

function rng(seed) {
  let x = seed;
  return () => (x = (x * 16807) % 2147483647) / 2147483647;
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const f1 = (v) => v.toFixed(1);

// ============ Day cycle ============
// The sun rises at 06:00, peaks at 12:00 and sets at 18:00; at night the moon follows the same arc.
// night: 0 = day, 1 = night (soft ±30 min transition around sunrise/sunset). dusk: twilight tint.
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const SKY = { rise: 6, set: 18, x0: 74, x1: 290, horizon: 196, peak: 78 };
export function skyAt(date) {
  const h = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
  const { rise, set, x0, x1, horizon, peak } = SKY;
  const len = set - rise;
  const arc = (t) => ({ x: x0 + (x1 - x0) * t, y: horizon - (horizon - peak) * 4 * t * (1 - t) });
  const day = h >= rise && h < set;
  const t = day ? (h - rise) / len : ((h - set + 24) % 24) / (24 - len);
  const night = 1 - (smooth(rise - 0.5, rise + 0.5, h) - smooth(set - 0.5, set + 0.5, h));
  const dusk = Math.max(0, 1 - Math.abs(h - rise) / 1.2, 1 - Math.abs(h - set) / 1.2);
  return { h, day, t, night, dusk, sun: day ? arc(t) : null, moon: day ? null : arc(t) };
}

// The glass: everything outside is the room, everything inside is weather.
const G = { x: 50, y: 40, w: 261, h: 192, r: 16 };

/** A line drawn as an ink outline with a colour core (the app's "sticker" stroke). */
function inkLine(d, color, w, parent, extra = {}) {
  const g = s('g', extra, parent);
  s('path', { d, fill: 'none', stroke: INK, 'stroke-width': w + 4.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
  const core = s('path', { d, fill: 'none', 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
  core.style.stroke = color; // a style, so var(--cc) works too
  return g;
}

/** Short brush dabs scattered over a box, as one path (cheap to draw). */
function hatch(R, { x, y, w, h, step = 14, len = 7, ang = -0.5, jitter = 4, skip = null }) {
  let d = '';
  for (let yy = y + step / 2; yy < y + h; yy += step) {
    const off = (Math.round(yy / step) % 2) * (step / 2);
    for (let xx = x + off + step / 2; xx < x + w; xx += step) {
      const px = xx + (R() - 0.5) * jitter, py = yy + (R() - 0.5) * jitter;
      if (skip && skip(px, py)) continue;
      const a = ang + (R() - 0.5) * 0.5;
      d += `M${f1(px)} ${f1(py)}l${f1(Math.cos(a) * len)} ${f1(Math.sin(a) * len)}`;
    }
  }
  return d;
}

function rain(opts = {}) {
  const p = `rs${++uid}`;
  const R = rng(11);
  const root = s('svg', { viewBox: '0 0 361 420', class: 'scn scn-rain', role: 'img', preserveAspectRatio: 'xMidYMid meet' });
  root.setAttribute('class', 'scn scn-rain');
  const defs = s('defs', {}, root);
  const clip = s('clipPath', { id: `${p}-glass` }, defs);
  s('rect', { x: G.x, y: G.y, width: G.w, height: G.h, rx: G.r }, clip);
  const dg = s('linearGradient', { id: `${p}-dusk`, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  s('stop', { offset: 0, 'stop-color': '#a996ee' }, dg);
  s('stop', { offset: '.55', 'stop-color': '#ff9fb0' }, dg);
  s('stop', { offset: 1, 'stop-color': '#ffc27a' }, dg);
  const pool = s('radialGradient', { id: `${p}-pool` }, defs);
  s('stop', { offset: 0, 'stop-color': '#ffd23f', 'stop-opacity': '.42' }, pool);
  s('stop', { offset: '.6', 'stop-color': '#ffd23f', 'stop-opacity': '.12' }, pool);
  s('stop', { offset: 1, 'stop-color': '#ffd23f', 'stop-opacity': 0 }, pool);

  // ---- wall with rhythmic brush dabs ----
  s('rect', { width: 361, height: 420, cls: 'wall' }, root);
  const inGlassFrame = (x, y) => x > 28 && x < 333 && y > 18 && y < 262;
  s('path', { cls: 'wall-dabs', d: hatch(R, { x: 0, y: 0, w: 361, h: 318, step: 17, len: 8, ang: -0.6, skip: inGlassFrame }), fill: 'none', 'stroke-width': 3.2, 'stroke-linecap': 'round' }, root);

  // ---- window frame ----
  s('rect', { x: 34, y: 24, width: 293, height: 224, rx: 26, cls: 'frame', stroke: INK, 'stroke-width': 4 }, root);

  // ---- the weather, clipped to the glass ----
  const sky = s('g', { 'clip-path': `url(#${p}-glass)` }, root);
  s('rect', { x: G.x, y: G.y, width: G.w, height: G.h, cls: 'sky-day' }, sky);
  const nightSky = s('rect', { x: G.x, y: G.y, width: G.w, height: G.h, cls: 'sky-night', opacity: 0 }, sky);
  const duskSky = s('rect', { x: G.x, y: G.y, width: G.w, height: G.h, cls: 'sky-dusk', fill: `url(#${p}-dusk)`, opacity: 0 }, sky);

  // swirling brush strokes (two tones, dabbed with dashes), drifting slowly
  const swirls = s('g', { cls: 'swirls' }, sky);
  const SW = [
    'M30 74 C 62 58, 92 92, 128 76 S 176 52, 204 70 C 222 82, 242 80, 252 66 a14 12 0 1 0 -22 -6',
    'M34 112 C 76 98, 108 126, 150 110 S 214 86, 252 104 S 300 118, 340 100',
    'M60 146 C 96 134, 120 156, 160 144 S 214 130, 238 140',
    'M268 60 a18 15 0 1 1 -20 20 a10 8 0 1 1 12 -10',
  ];
  SW.forEach((d, i) => {
    s('path', { d, cls: 'sw-a', fill: 'none', 'stroke-width': 7, 'stroke-linecap': 'round', 'stroke-dasharray': i % 2 ? '16 9' : '22 8' }, swirls);
    s('path', { d, cls: 'sw-b', fill: 'none', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-dasharray': '9 14', 'stroke-dashoffset': 7, transform: 'translate(0 5)' }, swirls);
  });

  // stars: little ink-outlined sparkles with dashed halos (night only)
  const stars = s('g', { cls: 'stars', opacity: 0 }, sky);
  const RS = rng(23);
  [[88, 60], [150, 50], [206, 98], [118, 122], [244, 52], [284, 130], [70, 100]].forEach(([x, y], i) => {
    const g = s('g', { transform: `translate(${x} ${y})` }, stars);
    if (i % 2 === 0) s('circle', { r: 9, fill: 'none', stroke: '#fff1a8', 'stroke-width': 2.2, 'stroke-dasharray': '3 4', cls: 'star-ring fb', delay: `${-RS() * 6}s` }, g);
    s('path', { d: 'M0 -6 L1.6 -1.6 6 0 1.6 1.6 0 6 -1.6 1.6 -6 0 -1.6 -1.6Z', fill: '#fff6c4', stroke: INK, 'stroke-width': 1.4, 'stroke-linejoin': 'round', cls: 'star', delay: `${-RS() * 4}s` }, g);
  });
  for (let i = 0; i < 16; i++) s('circle', { cx: f1(56 + RS() * 250), cy: f1(46 + RS() * 110), r: f1(1 + RS()), fill: '#fff6c4', cls: 'star dot', delay: `${-RS() * 4}s` }, stars);

  // sun and moon: a flat disc with an ink outline inside rings of short dashed strokes
  const halo = (g, colors) => {
    colors.forEach(([r, c, w, dash, op], i) => s('circle', { r, fill: 'none', stroke: c, 'stroke-width': w, 'stroke-dasharray': dash, 'stroke-linecap': 'round', opacity: op, cls: `ring fb ${i % 2 ? 'ccw' : 'cw'}` }, g));
  };
  const sunG = s('g', { cls: 'sun-g', opacity: 0 }, sky);
  halo(sunG, [[25, '#ffd23f', 5, '7 6', 0.95], [35, '#fff3b8', 4, '5 8', 0.75], [45, '#ffffff', 3, '3 9', 0.5]]);
  s('circle', { r: 15, fill: '#ffd23f', stroke: INK, 'stroke-width': 3 }, sunG);
  s('path', { d: 'M-8 -4 a9 9 0 0 1 7 -6', stroke: '#fff', 'stroke-width': 3, 'stroke-linecap': 'round', fill: 'none', opacity: 0.8 }, sunG);
  const moonG = s('g', { cls: 'moon-g', opacity: 0 }, sky);
  halo(moonG, [[23, '#fff1a8', 4.5, '6 7', 0.9], [33, '#c9d4ff', 3.5, '4 9', 0.65], [43, '#fff1a8', 2.5, '3 10', 0.4]]);
  s('circle', { r: 14, fill: '#fff6cc', stroke: INK, 'stroke-width': 3 }, moonG);
  s('path', { d: 'M3 -10 a11 11 0 0 1 0 20 a14 14 0 0 0 0 -20z', fill: '#f0dd96' }, moonG);
  s('circle', { cx: -4, cy: -2, r: 2.4, fill: '#e6d488' }, moonG);

  // the city: far row, then near row with hatching and windows
  const far = s('g', { cls: 'bld far' }, sky);
  const near = s('g', { cls: 'bld near' }, sky);
  const lights = s('g', {}, sky);
  const bldPath = (x, y, w, tilt) => `M${x} 240 V${y + tilt} Q${x + w / 2} ${y - 3} ${x + w} ${y - tilt} V240Z`;
  [[46, 176, 30, 2], [74, 156, 26, -3], [98, 184, 32, 2], [128, 146, 24, 3], [150, 172, 32, -2], [182, 158, 28, 2], [208, 140, 22, -3], [228, 174, 30, 2], [256, 152, 30, -2], [284, 166, 34, 3]]
    .forEach(([x, y, w, t]) => s('path', { d: bldPath(x, y, w, t), stroke: INK, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, far));
  const wins = [];
  let nearHatch = '';
  const RH = rng(41);
  [[40, 196, 46, 2], [86, 180, 40, -3], [128, 206, 32, 2], [160, 186, 48, -2], [208, 200, 36, 3], [244, 176, 42, -2], [286, 196, 38, 2]].forEach(([x, y, w, t]) => {
    s('path', { d: bldPath(x, y, w, t), stroke: INK, 'stroke-width': 3, 'stroke-linejoin': 'round' }, near);
    nearHatch += hatch(RH, { x: x + 2, y: y + 6, w: w - 4, h: 236 - y, step: 9, len: 5, ang: -1.45, jitter: 2 });
    for (let wy = y + 10; wy < 226; wy += 13) for (let wx = x + 7; wx + 7 < x + w - 3; wx += 12) wins.push([wx, wy]);
  });
  s('path', { d: nearHatch, cls: 'bld-hatch', fill: 'none', 'stroke-width': 2, 'stroke-linecap': 'round' }, near);
  // deterministic shuffled order: windows light up one by one as the goal fills
  const order = wins.map((w, i) => [w, (Math.sin(i * 12.9898) * 43758.5453) % 1]).sort((a, b) => a[1] - b[1]).map((a) => a[0]);
  const winEls = order.map(([x, y]) => s('rect', { x, y, width: 7, height: 9, rx: 2, cls: 'win', stroke: INK, 'stroke-width': 1.4 }, lights));

  // rain: short slanted dashes; two stacked copies loop seamlessly along the slant
  const RISE = 200, RUN = 73; // the copy above sits RUN px to the right
  // Each copy holds the SAME drops, the upper one shifted by exactly one tile (RUN, -RISE), so
  // when the layer has moved one tile the upper copy sits where the lower one started: no seam.
  // Drops span x -30…400 so neither copy ever leaves an empty corner on the 50…311 glass.
  const rainLayer = (cls, n, len, w) => {
    const g = s('g', { cls }, sky);
    const drops = [];
    for (let i = 0; i < n; i++) drops.push([-30 + R() * 430, 40 - len + R() * RISE]);
    let d = '';
    for (let k = 0; k < 2; k++) for (const [x0, y0] of drops) {
      d += `M${f1(x0 + k * RUN)} ${f1(y0 - k * RISE)}l${f1(-len * 0.36)} ${f1(len)}`;
    }
    s('path', { d, fill: 'none', 'stroke-width': w, 'stroke-linecap': 'round', cls: 'rain-stroke' }, g);
  };
  rainLayer('rain-b', 54, 9, 2.4);
  rainLayer('rain-a', 40, 14, 3.4);

  // glass edge + mullion
  s('rect', { x: G.x, y: G.y, width: G.w, height: G.h, rx: G.r, fill: 'none', stroke: INK, 'stroke-width': 3 }, root);
  s('rect', { x: 176.5, y: 40, width: 8, height: 192, rx: 3, cls: 'frame', stroke: INK, 'stroke-width': 2.5 }, root);
  s('path', { d: 'M62 52 q30 -6 52 4 M206 50 q24 -5 40 2', fill: 'none', stroke: '#ffffff', 'stroke-width': 3.5, 'stroke-linecap': 'round', opacity: 0.5 }, root);

  // sill
  s('rect', { x: 22, y: 240, width: 317, height: 16, rx: 8, cls: 'frame', stroke: INK, 'stroke-width': 3.5 }, root);

  // plant on the sill
  const plant = s('g', { cls: 'plant' }, root);
  [['M72 230 q-26 -10 -26 -36 q22 6 26 36z', 'leaf a'], ['M72 230 q8 -30 32 -34 q0 24 -32 34z', 'leaf b'], ['M72 230 q-6 -34 8 -48 q10 24 -8 48z', 'leaf c']].forEach(([d, cls]) => {
    const g = s('g', { cls }, plant);
    s('path', { d, fill: cls.endsWith('b') ? '#2f9e85' : '#3fbf9f', stroke: INK, 'stroke-width': 2.6, 'stroke-linejoin': 'round' }, g);
  });
  s('path', { d: 'M72 230 l-14 -22 M72 230 l18 -20 M72 230 l3 -30', stroke: INK, 'stroke-width': 1.6, 'stroke-linecap': 'round', fill: 'none', opacity: 0.45 }, plant);
  s('path', { d: 'M56 222 h32 l-4 18 h-24z', fill: '#ff8a6b', stroke: INK, 'stroke-width': 3, 'stroke-linejoin': 'round' }, root);
  s('path', { d: 'M54 220 h36', stroke: INK, 'stroke-width': 3, 'stroke-linecap': 'round' }, root);

  // lamp glow at night: soft pool + dashed halo rings around the bulb
  const lampOn = [];
  lampOn.push(s('ellipse', { cls: 'lamp-pool', cx: 128, cy: 306, rx: 150, ry: 96, fill: `url(#${p}-pool)` }, root));

  // desk
  s('rect', { x: -6, y: 318, width: 373, height: 20, rx: 6, cls: 'desk-top', stroke: INK, 'stroke-width': 3.5 }, root);
  s('rect', { x: -6, y: 336, width: 373, height: 90, cls: 'desk-front', stroke: INK, 'stroke-width': 3.5 }, root);
  s('path', { d: hatch(rng(5), { x: 0, y: 342, w: 361, h: 74, step: 15, len: 10, ang: 0, jitter: 3, skip: (x, y) => (y > 350 && y < 404 && ((x > 20 && x < 172) || (x > 192 && x < 342))) }), cls: 'grain', fill: 'none', 'stroke-width': 2.6, 'stroke-linecap': 'round' }, root);
  for (const x of [22, 194]) {
    s('rect', { x, y: 352, width: 148, height: 50, rx: 12, cls: 'drawer', stroke: INK, 'stroke-width': 3 }, root);
    s('rect', { x: x + 56, y: 372, width: 36, height: 9, rx: 4.5, fill: INK }, root);
  }

  // lamp
  s('ellipse', { cx: 64, cy: 318, rx: 26, ry: 7, fill: '#6a58e6', stroke: INK, 'stroke-width': 3 }, root);
  inkLine('M64 314 L84 270 L110 246', '#6a58e6', 6, root);
  s('circle', { cx: 84, cy: 270, r: 5.5, fill: '#6a58e6', stroke: INK, 'stroke-width': 2.5 }, root);
  const lampHalo = s('g', { cls: 'lamp-halo', transform: 'translate(124 271)' }, root);
  halo(lampHalo, [[14, '#ffd23f', 4, '5 5', 0.95], [24, '#fff3b8', 3.5, '4 7', 0.7], [34, '#ffd23f', 2.5, '3 9', 0.45]]);
  lampOn.push(lampHalo);
  // cone shade tilted toward the book, with the bulb peeking out of its mouth
  const shade = s('g', { transform: 'translate(118 258) rotate(-30)' }, root);
  const bulb = s('ellipse', { cx: 0, cy: 12, rx: 13, ry: 5, cls: 'bulb', stroke: INK, 'stroke-width': 2.5 }, shade);
  s('path', { d: 'M-8 -17 H8 L23 9 Q0 17 -23 9 Z', fill: '#6a58e6', stroke: INK, 'stroke-width': 3, 'stroke-linejoin': 'round' }, shade);
  s('path', { d: 'M-4 -11 L-13 4', stroke: '#fff', 'stroke-width': 3, 'stroke-linecap': 'round', opacity: 0.45 }, shade);
  s('rect', { x: -5, y: -23, width: 10, height: 7, rx: 3, fill: '#6a58e6', stroke: INK, 'stroke-width': 2.5 }, shade);

  // open book with a bookmark in the active course's colour
  s('path', { d: 'M140 320 q22 -16 44 -8 q22 -8 44 8 z', fill: '#e9e2f7', stroke: INK, 'stroke-width': 2.6, 'stroke-linejoin': 'round' }, root);
  s('path', { d: 'M144 316 q20 -18 40 -10 v12 q-20 -8 -40 -2z', fill: '#fffdf8', stroke: INK, 'stroke-width': 2.6, 'stroke-linejoin': 'round' }, root);
  s('path', { d: 'M184 306 q20 -8 40 10 v0 q-20 -6 -40 2z', fill: '#fffaf0', stroke: INK, 'stroke-width': 2.6, 'stroke-linejoin': 'round' }, root);
  s('path', { d: 'M152 310 q12 -8 26 -6 M152 315 q12 -6 26 -5 M190 306 q14 -2 26 6 M190 311 q14 -1 26 5', stroke: INK, 'stroke-opacity': '.3', 'stroke-width': 1.6, fill: 'none', 'stroke-linecap': 'round' }, root);
  const mark = s('path', { d: 'M181 314 v18 l4 -4 l4 4 v-19z', cls: 'ccf', stroke: INK, 'stroke-width': 2, 'stroke-linejoin': 'round' }, root);

  // mug + steam
  const mugG = s('g', { transform: 'translate(-16 0)' }, root);
  ['M242 286 q-6 -8 0 -16 t0 -16', 'M254 288 q6 -8 0 -16 t0 -16', 'M248 290 q-5 -7 0 -14 t0 -14'].forEach((d, i) =>
    s('path', { cls: `steam ${['', 'b', 'c'][i]}`, d, fill: 'none', stroke: INK, 'stroke-opacity': '.3', 'stroke-width': 3, 'stroke-linecap': 'round' }, mugG));
  const handle = inkLine('M266 298 a8 8 0 0 1 0 16', 'var(--cc)', 4.5, mugG);
  const mug = s('path', { cls: 'ccf', d: 'M230 292 h36 v22 a8 8 0 0 1 -8 8 h-20 a8 8 0 0 1 -8 -8z', stroke: INK, 'stroke-width': 3, 'stroke-linejoin': 'round' }, mugG);
  s('path', { d: 'M236 298 v14', stroke: '#fff', 'stroke-width': 3.5, 'stroke-linecap': 'round', opacity: 0.45 }, mugG);

  // cat (an orange tabby, from behind, watching the rain)
  const catOuter = s('g', { transform: 'translate(300 320) scale(1.16) translate(-300 -320)' }, root);
  const cat = s('g', { cls: 'cat', role: 'button', tabindex: 0, 'aria-label': 'Pet the cat' }, catOuter);
  const tail = s('g', { cls: 'tail' }, cat);
  inkLine('M318 316 q32 2 30 -24 q-1 -12 -10 -16', '#ffa95e', 8, tail);
  s('path', { d: 'M332 314 l4 -6 M343 300 l6 -3 M345 286 l6 1', stroke: '#e57f2c', 'stroke-width': 3.5, 'stroke-linecap': 'round' }, tail);
  s('ellipse', { cx: 300, cy: 316, rx: 32, ry: 7, fill: '#ffa95e', stroke: INK, 'stroke-width': 3.2 }, cat);
  s('path', { d: 'M274 316 C 268 290, 276 266, 300 264 C 324 266, 332 290, 326 316 Z', fill: '#ffa95e', stroke: INK, 'stroke-width': 3.4, 'stroke-linejoin': 'round' }, cat);
  const ear = s('g', { cls: 'ear' }, cat);
  s('path', { d: 'M310 242 l4 -22 l-17 12z', fill: '#ffa95e', stroke: INK, 'stroke-width': 3, 'stroke-linejoin': 'round' }, ear);
  s('path', { d: 'M310 238 l2 -11 l-8 6z', fill: '#ff9fb0' }, ear);
  const earL = s('g', { cls: 'ear-l' }, cat);
  s('path', { d: 'M290 242 l-4 -22 l17 12z', fill: '#ffa95e', stroke: INK, 'stroke-width': 3, 'stroke-linejoin': 'round' }, earL);
  s('path', { d: 'M290 238 l-2 -11 l8 6z', fill: '#ff9fb0' }, earL);
  s('circle', { cx: 300, cy: 251, r: 20, fill: '#ffa95e', stroke: INK, 'stroke-width': 3.2 }, cat);
  // tabby stripes, brushed
  s('path', { d: 'M292 235 q8 -3 16 0 M290 242 q10 -3 20 0 M284 282 q8 3 10 10 M316 282 q-8 3 -10 10 M282 298 q8 2 11 9 M318 298 q-8 2 -11 9 M300 274 v10', fill: 'none', stroke: '#e57f2c', 'stroke-width': 3.6, 'stroke-linecap': 'round' }, cat);

  // an invisible hit area so a quick tap anywhere on the cat counts
  s('ellipse', { cx: 300, cy: 286, rx: 38, ry: 56, fill: 'transparent', cls: 'cat-hit' }, cat);
  let pets = 0;
  const pet = (e) => {
    e.stopPropagation(); // the cat's tap is the cat's alone
    e.preventDefault();
    pets += 1;
    if (opts.onPet) opts.onPet(pets);
    if (reducedMotion()) return;
    cat.animate([
      { transform: 'scale(1, 1)' }, { transform: 'scale(1.08, .88)', offset: 0.25 },
      { transform: 'scale(.95, 1.07)', offset: 0.55 }, { transform: 'scale(1.02, .98)', offset: 0.8 }, { transform: 'scale(1, 1)' },
    ], { duration: 520, easing: 'ease-out' });
    ear.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(16deg)', offset: 0.3 }, { transform: 'rotate(-6deg)', offset: 0.6 }, { transform: 'rotate(0)' }], { duration: 420, easing: 'ease-out' });
    earL.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-12deg)', offset: 0.35 }, { transform: 'rotate(4deg)', offset: 0.65 }, { transform: 'rotate(0)' }], { duration: 440, delay: 60, easing: 'ease-out' });
    tail.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-22deg)', offset: 0.3 }, { transform: 'rotate(14deg)', offset: 0.65 }, { transform: 'rotate(0)' }], { duration: 700, easing: 'ease-in-out', composite: 'add' });
    // a little line-drawn heart floats up
    const hx = 286 + Math.random() * 28;
    const heart = s('path', { d: 'M0 7 C -9 0 -9 -8 -3.5 -8 C -1.2 -8 0 -6 0 -4.5 C 0 -6 1.2 -8 3.5 -8 C 9 -8 9 0 0 7Z', fill: '#ff9fb0', stroke: INK, 'stroke-width': 2.2, 'stroke-linejoin': 'round' }, root);
    heart.animate([
      { transform: `translate(${hx}px, 226px) scale(.3)`, opacity: 0 },
      { transform: `translate(${hx - 4}px, 208px) scale(1.15)`, opacity: 1, offset: 0.25 },
      { transform: `translate(${hx + 6}px, 180px) scale(1)`, opacity: 1, offset: 0.7 },
      { transform: `translate(${hx}px, 160px) scale(.9)`, opacity: 0 },
    ], { duration: 1100, easing: 'ease-out' }).finished.then(() => heart.remove()).catch(() => heart.remove());
    setTimeout(() => heart.remove(), 1600);
  };
  cat.addEventListener('click', pet);
  cat.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') pet(e); });

  // night: the room dims (not the window); the lamp's light stays on top
  s('path', { cls: 'room-dim', d: `M0 0 H361 V420 H0z M${G.x + G.r} ${G.y} H${G.x + G.w - G.r} a${G.r} ${G.r} 0 0 1 ${G.r} ${G.r} V${G.y + G.h - G.r} a${G.r} ${G.r} 0 0 1 -${G.r} ${G.r} H${G.x + G.r} a${G.r} ${G.r} 0 0 1 -${G.r} -${G.r} V${G.y + G.r} a${G.r} ${G.r} 0 0 1 ${G.r} -${G.r}z`, 'fill-rule': 'evenodd', fill: '#2b1f55' }, root);
  root.append(lampOn[0], lampHalo, shade);

  let lastLit = -1, lastSky = '';
  const paintSky = (now) => {
    const k = skyAt(now);
    const key = `${now.getHours()}:${now.getMinutes()}`;
    if (key === lastSky) return k;
    lastSky = key;
    const f = (v) => v.toFixed(3);
    root.style.setProperty('--night', f(k.night));
    nightSky.setAttribute('opacity', f(k.night));
    duskSky.setAttribute('opacity', f(Math.min(1, k.dusk * 1.25)));
    stars.setAttribute('opacity', f(smooth(0.35, 1, k.night)));
    const shade = `brightness(${f(1 - k.night * 0.38)})`;
    far.style.filter = shade; near.style.filter = shade;
    if (k.sun) sunG.setAttribute('transform', `translate(${f1(k.sun.x)} ${f1(k.sun.y)})`);
    if (k.moon) moonG.setAttribute('transform', `translate(${f1(k.moon.x)} ${f1(k.moon.y)})`);
    sunG.setAttribute('opacity', k.sun ? 1 : 0);
    moonG.setAttribute('opacity', k.moon ? 1 : 0);
    root.classList.toggle('night', !k.day);
    root.classList.toggle('dusk', k.dusk > 0.3);
    lampOn.forEach((n) => n.classList.toggle('on', !k.day));
    bulb.classList.toggle('on', !k.day);
    return k;
  };
  return {
    root,
    sky: paintSky,
    update(d) {
      const k = paintSky(new Date(d.now ?? Date.now()));
      mark.style.setProperty('--cc', d.color);
      const mc = d.colors.find((c) => c !== d.color) || d.color;
      mug.style.setProperty('--cc', mc); handle.style.setProperty('--cc', mc);
      const lit = Math.round(winEls.length * clamp01(d.progress));
      if (lit !== lastLit) {
        lastLit = lit;
        winEls.forEach((w, i) => w.setAttribute('class', i < lit ? (i % 5 === 0 ? 'win on twinkle' : 'win on') : 'win'));
      }
      root.setAttribute('aria-label', `A desk by a rainy window with an orange cat watching the rain (${k.day ? 'daytime, the sun is out' : 'night, moon and stars out, desk lamp on'}); ${lit} of ${winEls.length} city windows lit by today's study time`);
    },
  };
}

/** opts.onPet(count): called when the cat is tapped (play its sound there). */
export function createRainScene(opts = {}) {
  const sc = rain(opts);
  sc.kind = 'rain';
  return sc;
}
