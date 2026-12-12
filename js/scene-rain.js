// "Yağmur" (rain) focus scene, ported from Ders Zamanı 1.5.4 (js/scenes.js, rain + skyAt).
// A desk by a rainy window: the sun and moon follow the real clock (day/night cycle), and the
// city's windows light up one by one as today's study time fills the daily goal.
// Plain SVG built with createElementNS; motion is CSS transform/opacity only (styles.css → .scn).
// update(d): d = { now, progress 0…1, color (active course), colors (today's courses) }.

const NS = 'http://www.w3.org/2000/svg';
let uid = 0;

// s("rect", { x: 1, cls: "a", cc: "#fff" }, parent) — cc: course colour (CSS variable --cc)
function s(tag, attrs = {}, parent, text) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null) continue;
    if (k === 'cls') n.setAttribute('class', v);
    else if (k === 'cc') n.style.setProperty('--cc', v);
    else if (k === 'delay') n.style.animationDelay = v;
    else if (k === 'dur') n.style.animationDuration = v;
    else if (k === 'dx') n.style.setProperty('--dx', v);
    else n.setAttribute(k, String(v));
  }
  if (text != null) n.textContent = text;
  if (parent) parent.appendChild(n);
  return n;
}

function rng(seed) {
  let x = seed;
  return () => (x = (x * 16807) % 2147483647) / 2147483647;
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// ============ Day cycle ============
// The sun rises at 06:00, peaks at 12:00 and sets at 18:00; at night the moon follows the same arc.
// night: 0 = day, 1 = night (soft ±30 min transition around sunrise/sunset). dusk: twilight tint.
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const SKY = { rise: 6, set: 18, x0: 56, x1: 305, horizon: 204, peak: 72 };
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

// ============ The rainy room ============
function rain() {
  const p = `lf${++uid}`;
  const R = rng(7);
  const root = s('svg', { viewBox: '0 0 361 420', cls: 'scn scn-rain', role: 'img', preserveAspectRatio: 'xMidYMid meet' });
  const defs = s('defs', {}, root);
  const lg = (id, a, b) => { const g = s('linearGradient', { id: `${p}-${id}`, x1: 0, y1: 0, x2: 0, y2: 1 }, defs); s('stop', { offset: 0, 'stop-color': a }, g); s('stop', { offset: 1, 'stop-color': b }, g); };
  lg('wall', 'var(--wall-a)', 'var(--wall-b)');
  lg('sky', 'var(--sky-a)', 'var(--sky-b)');
  const glow = s('radialGradient', { id: `${p}-glow` }, defs);
  s('stop', { offset: 0, 'stop-color': 'var(--glow)', 'stop-opacity': '.75' }, glow);
  s('stop', { offset: '.55', 'stop-color': 'var(--glow)', 'stop-opacity': '.22' }, glow);
  s('stop', { offset: 1, 'stop-color': 'var(--glow)', 'stop-opacity': 0 }, glow);
  const sun = s('radialGradient', { id: `${p}-sun` }, defs);
  s('stop', { offset: 0, 'stop-color': 'var(--sun)' }, sun);
  s('stop', { offset: '.6', 'stop-color': 'var(--sun)', 'stop-opacity': '.5' }, sun);
  s('stop', { offset: 1, 'stop-color': 'var(--sun)', 'stop-opacity': 0 }, sun);
  const moonG = s('radialGradient', { id: `${p}-moon` }, defs);
  s('stop', { offset: 0, 'stop-color': '#fff6d8', 'stop-opacity': '.55' }, moonG);
  s('stop', { offset: 1, 'stop-color': '#fff6d8', 'stop-opacity': 0 }, moonG);
  lg('night', '#0e1230', '#2b2552');
  const lampG = s('radialGradient', { id: `${p}-lamp` }, defs);
  s('stop', { offset: 0, 'stop-color': 'var(--glow)', 'stop-opacity': '.55' }, lampG);
  s('stop', { offset: '.5', 'stop-color': 'var(--glow)', 'stop-opacity': '.18' }, lampG);
  s('stop', { offset: 1, 'stop-color': 'var(--glow)', 'stop-opacity': 0 }, lampG);
  const win = s('clipPath', { id: `${p}-win` }, defs); s('rect', { x: 48, y: 38, width: 265, height: 196, rx: 16 }, win);
  const flt = s('filter', { id: `${p}-soft`, x: '-20%', y: '-20%', width: '140%', height: '140%' }, defs);
  s('feDropShadow', { dx: 0, dy: 6, stdDeviation: 6, 'flood-color': '#342454', 'flood-opacity': '.14' }, flt);

  s('rect', { width: 361, height: 420, fill: `url(#${p}-wall)` }, root);
  s('rect', { x: 38, y: 28, width: 285, height: 216, rx: 24, fill: 'var(--frame)', filter: `url(#${p}-soft)` }, root);
  const sky = s('g', { 'clip-path': `url(#${p}-win)` }, root);
  s('rect', { x: 48, y: 38, width: 265, height: 196, fill: `url(#${p}-sky)` }, sky);
  // gece gökyüzü + alacakaranlık (opaklıkları saate göre)
  const nightSky = s('rect', { cls: 'night-sky', x: 48, y: 38, width: 265, height: 196, fill: `url(#${p}-night)`, opacity: 0 }, sky);
  const duskSky = s('rect', { cls: 'dusk-sky', x: 48, y: 38, width: 265, height: 196, fill: '#ff9a6b', opacity: 0 }, sky);
  const stars = s('g', { cls: 'stars', opacity: 0 }, sky);
  const RSt = rng(23);
  for (let i = 0; i < 26; i++) s('circle', { cls: i % 3 ? 'star' : 'star tw2', cx: (52 + RSt() * 257).toFixed(1), cy: (42 + RSt() * 120).toFixed(1), r: (0.6 + RSt() * 0.9).toFixed(2), fill: '#fff', delay: `${-RSt() * 4}s` }, stars);
  const sunG = s('g', { cls: 'sun-g', opacity: 0 }, sky);
  s('circle', { r: 46, fill: `url(#${p}-sun)` }, sunG);
  s('circle', { r: 17, fill: 'var(--sun)' }, sunG);
  const moonEl = s('g', { cls: 'moon-g', opacity: 0 }, sky);
  s('circle', { r: 40, fill: `url(#${p}-moon)` }, moonEl);
  s('circle', { r: 14, fill: '#f6f1dc' }, moonEl);
  s('circle', { cx: -4, cy: -3, r: 3.2, fill: '#cfc8ae', opacity: '.55' }, moonEl);
  s('circle', { cx: 5, cy: 4, r: 2.2, fill: '#cfc8ae', opacity: '.5' }, moonEl);
  s('circle', { cx: 3, cy: -7, r: 1.4, fill: '#cfc8ae', opacity: '.45' }, moonEl);
  const far = s('g', { fill: 'var(--bld-far)' }, sky), near = s('g', { fill: 'var(--bld-near)' }, sky);
  const lights = s('g', {}, sky);
  [[44, 150, 30], [72, 128, 26], [96, 160, 34], [128, 118, 24], [150, 146, 32], [184, 132, 28], [210, 108, 22], [230, 150, 30], [258, 126, 30], [286, 140, 34]]
    .forEach(([x, y, w]) => s('rect', { x, y, width: w, height: 240 - y, rx: 4 }, far));
  const wins = [];
  [[40, 182, 44], [86, 166, 38], [126, 196, 30], [158, 174, 46], [206, 188, 34], [242, 160, 40], [284, 184, 36]].forEach(([x, y, w]) => {
    s('rect', { x, y, width: w, height: 240 - y, rx: 6 }, near);
    for (let wy = y + 10; wy < 226; wy += 13) for (let wx = x + 7; wx + 6 < x + w - 3; wx += 11) wins.push([wx, wy]);
  });
  // deterministik karışık sıra: hedefe yaklaştıkça sırayla yanar
  const order = wins.map((w, i) => [w, (Math.sin(i * 12.9898) * 43758.5453) % 1]).sort((a, b) => a[1] - b[1]).map((a) => a[0]);
  const winEls = order.map(([x, y], i) => s('rect', { x, y, width: 6, height: 8, rx: 1.5, cls: 'win', delay: `${-i * 0.37}s` }, lights));
  const rainG = (cls, n, len, w) => {
    const g = s('g', { cls, stroke: 'var(--rain)', 'stroke-width': w, 'stroke-linecap': 'round' }, sky);
    for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) { const x = 48 + R() * 265, y = 38 + R() * 204 + k * 204; s('line', { x1: x, y1: y, x2: x - 2, y2: y + len }, g); }
  };
  rainG('rain-b', 34, 9, 1.2); rainG('rain-a', 26, 14, 1.6);
  const drop = (cls, cx, cy, r) => { const g = s('g', { cls }, sky); s('circle', { cx, cy, r, fill: '#fff', opacity: '.7' }, g); s('path', { d: `M${cx} ${cy - r - 1} v-13`, stroke: '#fff', 'stroke-opacity': '.25', 'stroke-width': 2, 'stroke-linecap': 'round' }, g); };
  drop('drop', 96, 70, 3.2); drop('drop b', 214, 60, 2.6);
  s('rect', { x: 177.5, y: 38, width: 6, height: 196, rx: 3, fill: 'var(--frame)' }, root);
  s('rect', { x: 48, y: 38, width: 265, height: 196, rx: 16, fill: 'none', stroke: 'var(--frame-edge)', 'stroke-width': 2 }, root);
  // ışık zinciri (kuadratik eğri üzerinde noktalar)
  s('path', { d: 'M46 42 Q113 80 180.5 52 T315 42', fill: 'none', stroke: 'var(--muted)', 'stroke-opacity': '.55', 'stroke-width': 1.5 }, root);
  const bulbs = s('g', {}, root);
  const BC = ['#ffd27a', '#ff9fb0', '#9ee6d9', '#c7bcff'];
  const qb = (t, a, c, b) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * c + t * t * b;
  for (let i = 0; i < 12; i++) {
    const u = (i + 0.5) / 12 * 2;
    const [x, y] = u < 1 ? [qb(u, 46, 113, 180.5), qb(u, 42, 80, 52)] : [qb(u - 1, 180.5, 248, 315), qb(u - 1, 52, 24, 42)];
    s('rect', { x: x - 1.5, y, width: 3, height: 3, fill: 'var(--muted)', opacity: '.6' }, bulbs);
    s('circle', { cx: x, cy: y + 7, r: 8.5, fill: BC[i % 4], cls: 'halo', delay: `${-i * 0.7}s` }, bulbs);
    s('ellipse', { cx: x, cy: y + 7, rx: 3.6, ry: 4.6, fill: BC[i % 4], cls: 'bulb', delay: `${-i * 0.7}s` }, bulbs);
  }
  s('rect', { x: 28, y: 240, width: 305, height: 14, rx: 7, fill: 'var(--frame)', filter: `url(#${p}-soft)` }, root);
  // saksı
  s('path', { cls: 'leaf', d: 'M66 236 q-22 -12 -20 -34 q18 6 20 34z', fill: '#3fa37a' }, root);
  s('path', { cls: 'leaf b', d: 'M66 236 q10 -26 30 -30 q-2 22 -30 30z', fill: '#2f8f69' }, root);
  s('path', { cls: 'leaf', d: 'M66 236 q-2 -30 8 -42 q8 20 -8 42z', fill: '#49b689' }, root);
  s('path', { d: 'M52 228 h28 l-3 14 a4 4 0 0 1 -4 3 h-14 a4 4 0 0 1 -4 -3z', fill: '#e8846b' }, root);
  const lampOn = [s('circle', { cls: 'glow', cx: 118, cy: 318, r: 120, fill: `url(#${p}-glow)` }, root)];
  // masa
  s('rect', { x: 0, y: 318, width: 361, height: 16, rx: 4, fill: 'var(--desk)' }, root);
  s('rect', { x: 0, y: 332, width: 361, height: 88, fill: 'var(--desk-front)' }, root);
  s('rect', { x: 0, y: 332, width: 361, height: 3, fill: '#000', opacity: '.06' }, root);
  s('rect', { x: 196, y: 352, width: 142, height: 48, rx: 12, fill: '#000', opacity: '.05' }, root);
  s('rect', { x: 250, y: 370, width: 34, height: 8, rx: 4, fill: '#000', opacity: '.12' }, root);
  s('rect', { x: 22, y: 352, width: 150, height: 48, rx: 12, fill: '#000', opacity: '.05' }, root);
  s('rect', { x: 80, y: 370, width: 34, height: 8, rx: 4, fill: '#000', opacity: '.12' }, root);
  // lamba
  s('ellipse', { cx: 64, cy: 318, rx: 24, ry: 6, fill: 'var(--lamp)' }, root);
  s('path', { d: 'M64 316 L86 262 L118 252', fill: 'none', stroke: 'var(--lamp)', 'stroke-width': 6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, root);
  s('circle', { cx: 86, cy: 262, r: 5, fill: 'var(--lamp)' }, root);
  s('path', { d: 'M104 236 l34 6 a6 6 0 0 1 4 9 l-12 18 a40 40 0 0 1 -40 -8z', fill: 'var(--lamp)' }, root);
  lampOn.push(s('ellipse', { cls: 'glow', cx: 112, cy: 264, rx: 18, ry: 6, transform: 'rotate(30 112 264)', fill: 'var(--glow)' }, root));
  // kitap (ayraç aktif dersin renginde)
  s('path', { d: 'M128 322 q28 -10 52 -2 v8 q-24 -8 -52 2z', fill: 'var(--page-c)' }, root);
  s('path', { d: 'M180 320 q24 -8 52 2 v8 q-28 -10 -52 -2z', fill: 'var(--page-c)', opacity: '.92' }, root);
  s('path', { d: 'M140 318 q16 -5 32 -2 M190 316 q16 -3 32 2', stroke: 'var(--muted)', 'stroke-opacity': '.35', 'stroke-width': 1.4, fill: 'none', 'stroke-linecap': 'round' }, root);
  const mark = s('rect', { cls: 'ccf', x: 150, y: 327, width: 64, height: 4, rx: 2, opacity: '.85' }, root);
  // kupa + buhar
  ['M244 288 q-6 -8 0 -16 t0 -16', 'M254 290 q6 -8 0 -16 t0 -16', 'M249 292 q-5 -7 0 -14 t0 -14'].forEach((d, i) =>
    s('path', { cls: `steam ${['', 'b', 'c'][i]}`, d, fill: 'none', stroke: 'var(--fg)', 'stroke-opacity': i === 2 ? '.22' : '.28', 'stroke-width': i === 2 ? 2.5 : 3, 'stroke-linecap': 'round' }, root));
  const mug = s('path', { cls: 'ccf', d: 'M232 292 h34 v22 a8 8 0 0 1 -8 8 h-18 a8 8 0 0 1 -8 -8z' }, root);
  const handle = s('path', { cls: 'ccs', d: 'M266 298 a8 8 0 0 1 0 16', fill: 'none', 'stroke-width': 5 }, root);
  s('rect', { x: 236, y: 296, width: 6, height: 16, rx: 3, fill: '#fff', opacity: '.35' }, root);
  // kedi (arkadan, pencereye bakıyor)
  s('path', { cls: 'tail', d: 'M314 314 q30 4 30 -22 q0 -14 -10 -18', fill: 'none', stroke: 'var(--cat)', 'stroke-width': 9, 'stroke-linecap': 'round' }, root);
  s('ellipse', { cx: 298, cy: 292, rx: 27, ry: 30, fill: 'var(--cat)' }, root);
  s('ellipse', { cx: 298, cy: 318, rx: 30, ry: 6, fill: 'var(--cat)' }, root);
  s('circle', { cx: 298, cy: 254, r: 19, fill: 'var(--cat)' }, root);
  s('path', { d: 'M283 247 l-2 -20 l15 11z', fill: 'var(--cat)' }, root);
  s('path', { cls: 'ear', d: 'M313 247 l2 -20 l-15 11z', fill: 'var(--cat)' }, root);
  // gece: oda loşlaşır (pencere hariç), masa lambası ışığı ve süsler karartmanın üstünde kalır
  s('path', { cls: 'room-dim', d: 'M0 0 H361 V420 H0z M64 38 H297 a16 16 0 0 1 16 16 V218 a16 16 0 0 1 -16 16 H64 a16 16 0 0 1 -16 -16 V54 a16 16 0 0 1 16 -16z', 'fill-rule': 'evenodd', fill: '#0b0d22' }, root);
  lampOn.push(s('ellipse', { cls: 'lamp-pool', cx: 128, cy: 300, rx: 150, ry: 96, fill: `url(#${p}-lamp)` }, root));
  root.appendChild(bulbs);

  let lastLit = -1, lastSky = '';
  const paintSky = (now) => {
    const k = skyAt(now);
    const key = `${now.getHours()}:${now.getMinutes()}`;
    if (key === lastSky) return k;
    lastSky = key;
    const f = (v) => v.toFixed(3);
    root.style.setProperty('--night', f(k.night));
    nightSky.setAttribute('opacity', f(k.night));
    duskSky.setAttribute('opacity', f(k.dusk * (0.42 - k.night * 0.22)));
    stars.setAttribute('opacity', f(smooth(0.35, 1, k.night)));
    const shade = `brightness(${f(1 - k.night * 0.42)})`;
    far.style.filter = shade; near.style.filter = shade;
    if (k.sun) sunG.setAttribute('transform', `translate(${k.sun.x.toFixed(1)} ${k.sun.y.toFixed(1)})`);
    if (k.moon) moonEl.setAttribute('transform', `translate(${k.moon.x.toFixed(1)} ${k.moon.y.toFixed(1)})`);
    sunG.setAttribute('opacity', k.sun ? 1 : 0);
    moonEl.setAttribute('opacity', k.moon ? 1 : 0);
    root.classList.toggle('night', !k.day);
    lampOn.forEach((n) => n.classList.toggle('on', !k.day));
    return k;
  };
  return {
    root,
    tie: 'Yanan pencere',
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
      root.setAttribute('aria-label', `A desk by a rainy window (${k.day ? 'daytime, the sun is out' : 'night, moon and stars out, desk lamp on'}); ${lit} of ${winEls.length} city windows lit by today's study time`);
    },
  };
}

export function createRainScene() {
  const sc = rain();
  sc.kind = 'rain';
  return sc;
}
